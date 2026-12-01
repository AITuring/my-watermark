import * as THREE from "three";
import type { ShallowWater } from "./ShallowWater";

const WIDTH = 1532;
const HEIGHT = 964;
const PAINTING = { x: 69, y: 39, width: 1380, height: 896 };

const vertexShader = `
uniform sampler2D uWater;
uniform float uLift;
uniform float uDrift;
varying vec2 vUv;
void main() {
    vUv = uv;
    // The simulation stores rows top-to-bottom; PlaneGeometry UVs run from
    // bottom-to-top, so invert only the water lookup.
    vec2 waterUv = vec2(uv.x, 1.0 - uv.y);
    vec4 state = texture2D(uWater, waterUv);
    float elevation = state.r - 0.5;
    float velocityX = state.g - 0.5;
    float velocityY = state.b - 0.5;
    vec3 displaced = position;
    // One continuous sheet carries the whole reference line drawing.  The
    // height and momentum fields therefore bend neighbouring lines together
    // instead of letting independent strokes cross each other.
    displaced.x += velocityX * uDrift + elevation * 2.0;
    displaced.y += elevation * uLift - velocityY * 25.0;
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
    // A restrained wash lets the physically displaced crest read between the
    // brush lines while keeping the paper visible beneath it.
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
    private readonly lineTexture: THREE.Texture;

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
                uLines: { value: this.lineTexture },
                // The shallow-water solver is expressed in painted pixels;
                // these gains expose its measured crest height and momentum
                // without letting neighbouring rows shear apart.
                uLift: { value: 120 },
                uDrift: { value: 20 },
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

    step() {
        this.water.writePixels();
        this.waterTexture.needsUpdate = true;
    }

    dispose() {
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
        this.waterTexture.dispose();
        this.lineTexture.dispose();
    }
}

