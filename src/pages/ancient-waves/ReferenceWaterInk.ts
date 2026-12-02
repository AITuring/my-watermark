import * as THREE from "three";
import type { ShallowWater } from "./ShallowWater";

const WIDTH = 1532;
const HEIGHT = 964;
const PAINTING = { x: 69, y: 39, width: 1380, height: 896 };
const FLOW_RANGE = 48;

const vertexShader = `
uniform sampler2D uWater;
uniform sampler2D uFlow;
uniform float uLift;
uniform float uFlowRange;
varying vec2 vUv;
void main() {
    vUv = uv;
    vec2 waterUv = vec2(uv.x, 1.0 - uv.y);
    vec4 state = texture2D(uWater, waterUv);
    vec4 flow = texture2D(uFlow, waterUv);
    float elevation = state.r - 0.5;
    vec2 materialOffset = (flow.rg - 0.5) * uFlowRange;
    vec3 displaced = position;
    // The entire reference drawing is one material sheet. Its position is
    // driven by integrated fluid momentum plus the instantaneous free surface.
    displaced.x += materialOffset.x + elevation * 2.0;
    displaced.y += materialOffset.y + elevation * uLift;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
}
`;

const fragmentShader = `
uniform sampler2D uLines;
uniform sampler2D uWater;
varying vec2 vUv;
void main() {
    vec4 ink = texture2D(uLines, vUv);
    vec2 waterUv = vec2(vUv.x, 1.0 - vUv.y);
    float elevation = texture2D(uWater, waterUv).r - 0.5;
    float washAlpha = min(0.045, abs(elevation) * 0.12);
    vec4 wash = vec4(vec3(0.22, 0.24, 0.21), washAlpha);
    gl_FragColor = ink.a < 0.01
        ? wash
        : vec4(mix(wash.rgb, ink.rgb, ink.a), max(wash.a, ink.a));
    #include <colorspace_fragment>
}
`;

export class ReferenceWaterInk {
    readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
    private readonly waterTexture: THREE.DataTexture;
    private readonly flowTexture: THREE.DataTexture;
    private readonly lineTexture: THREE.Texture;
    private readonly flow = new Float32Array(112 * 72 * 2);
    private readonly flowPixels = new Uint8Array(112 * 72 * 4);

    constructor(private readonly water: ShallowWater) {
        this.waterTexture = new THREE.DataTexture(
            water.rgba,
            water.columns,
            water.rows,
            THREE.RGBAFormat,
            THREE.UnsignedByteType,
        );
        this.waterTexture.minFilter = THREE.LinearFilter;
        this.waterTexture.magFilter = THREE.LinearFilter;
        this.waterTexture.wrapS = THREE.ClampToEdgeWrapping;
        this.waterTexture.wrapT = THREE.ClampToEdgeWrapping;
        this.waterTexture.needsUpdate = true;

        for (let index = 0; index < this.flowPixels.length; index += 4) {
            this.flowPixels[index] = 128;
            this.flowPixels[index + 1] = 128;
            this.flowPixels[index + 2] = 128;
            this.flowPixels[index + 3] = 255;
        }
        this.flowTexture = new THREE.DataTexture(
            this.flowPixels,
            water.columns,
            water.rows,
            THREE.RGBAFormat,
            THREE.UnsignedByteType,
        );
        this.flowTexture.minFilter = THREE.LinearFilter;
        this.flowTexture.magFilter = THREE.LinearFilter;
        this.flowTexture.wrapS = THREE.ClampToEdgeWrapping;
        this.flowTexture.wrapT = THREE.ClampToEdgeWrapping;
        this.flowTexture.needsUpdate = true;

        this.lineTexture = new THREE.TextureLoader().load("/ancient-waves/ma-yuan-water-lines.png");
        this.lineTexture.colorSpace = THREE.SRGBColorSpace;
        this.lineTexture.minFilter = THREE.LinearFilter;
        this.lineTexture.magFilter = THREE.LinearFilter;
        this.lineTexture.wrapS = THREE.ClampToEdgeWrapping;
        this.lineTexture.wrapT = THREE.ClampToEdgeWrapping;

        const geometry = new THREE.PlaneGeometry(PAINTING.width, PAINTING.height, 180, 120);
        const material = new THREE.ShaderMaterial({
            vertexShader,
            fragmentShader,
            uniforms: {
                uWater: { value: this.waterTexture },
                uFlow: { value: this.flowTexture },
                uLines: { value: this.lineTexture },
                uLift: { value: 120 },
                uFlowRange: { value: FLOW_RANGE },
            },
            transparent: true,
            depthTest: false,
            depthWrite: false,
            side: THREE.DoubleSide,
        });
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.position.set(
            PAINTING.x + PAINTING.width / 2 - WIDTH / 2,
            HEIGHT / 2 - PAINTING.y - PAINTING.height / 2,
            35,
        );
        this.mesh.renderOrder = 2;
        this.mesh.frustumCulled = false;
    }

    step(dt: number) {
        this.water.writePixels();
        const dx = PAINTING.width / (this.water.columns - 1);
        const dy = PAINTING.height / (this.water.rows - 1);
        for (let row = 0; row < this.water.rows; row++) {
            for (let col = 0; col < this.water.columns; col++) {
                const sample = this.water.sample(col * dx, row * dy);
                const index = row * this.water.columns + col;
                const offset = index * 2;
                // Integrate perturbations around the mean current. This gives
                // the painted sheet inertia and a damped return after a crest.
                this.flow[offset] = (this.flow[offset]
                    + (sample.velocityX - 58) * dt) * Math.exp(-0.10 * dt);
                this.flow[offset + 1] = (this.flow[offset + 1]
                    + sample.velocityY * dt) * Math.exp(-0.18 * dt);
                this.flow[offset] = Math.max(-FLOW_RANGE, Math.min(FLOW_RANGE, this.flow[offset]));
                this.flow[offset + 1] = Math.max(-FLOW_RANGE, Math.min(FLOW_RANGE, this.flow[offset + 1]));
                const pixel = index * 4;
                this.flowPixels[pixel] = Math.round((this.flow[offset] / FLOW_RANGE + 0.5) * 255);
                this.flowPixels[pixel + 1] = Math.round((this.flow[offset + 1] / FLOW_RANGE + 0.5) * 255);
                this.flowPixels[pixel + 2] = 128;
                this.flowPixels[pixel + 3] = 255;
            }
        }
        this.flowTexture.needsUpdate = true;
        this.waterTexture.needsUpdate = true;
    }

    dispose() {
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
        this.waterTexture.dispose();
        this.flowTexture.dispose();
        this.lineTexture.dispose();
    }
}

