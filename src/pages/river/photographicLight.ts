import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { resolveExternalAssetUrl } from '@/utils/asset-url';
/** Local/CDN CC0 HDR captures are decoded into linear radiance, with PMREM for PBR objects. */
export function photographicLight(scene:THREE.Scene,renderer:THREE.WebGLRenderer,forest:boolean,onLoad?:(texture:THREE.DataTexture)=>void,skyBackground=false,onError?:()=>void){
    let background:THREE.DataTexture|null=null;
    let disposed=false,hdr:THREE.DataTexture|null=null,environment:THREE.WebGLRenderTarget|null=null;
    const pmrem=new THREE.PMREMGenerator(renderer);pmrem.compileEquirectangularShader();
    new RGBELoader().load(resolveExternalAssetUrl(forest?'/river/forest.hdr':'/river/overcast.hdr'),texture=>{
        if(disposed){texture.dispose();return;}
        texture.mapping=THREE.EquirectangularReflectionMapping;
        environment=pmrem.fromEquirectangular(texture);scene.environment=environment.texture;
        if(skyBackground){
            // Raw equirectangular HDR is no longer needed once PMREM is generated and overcast sky is loaded.
            texture.dispose();
            new RGBELoader().load(resolveExternalAssetUrl('/river/overcast.hdr'),sky=>{if(disposed){sky.dispose();return;}sky.mapping=THREE.EquirectangularReflectionMapping;background=sky;scene.background=sky;},undefined,error=>console.error('Sky HDR unavailable',error));
        } else {
            hdr=texture;
            scene.background=texture;
        }
        scene.environmentIntensity=forest?1.8:1;scene.backgroundIntensity=forest?.75:.8;
        onLoad?.(texture);
    },undefined,error=>{console.error('HDR environment unavailable',error);if(!disposed)onError?.();});
    return()=>{disposed=true;scene.environment=null;scene.background=null;hdr?.dispose();background?.dispose();environment?.dispose();pmrem.dispose();};
}
