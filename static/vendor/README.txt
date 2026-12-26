Three.js 0.170.0
Source: https://registry.npmjs.org/three/-/three-0.170.0.tgz
Vendored file: package/build/three.module.min.js -> three.module.js
License: MIT (see THREE-LICENSE.txt)
No CDN is contacted at runtime.

RoomEnvironment.js is from three 0.170.0, examples/jsm/environments/RoomEnvironment.js.
Only its module import is adjusted to ./three.module.js. License: MIT (THREE-LICENSE.txt).

three-mesh-bvh 0.9.5
Source: https://registry.npmjs.org/three-mesh-bvh/-/three-mesh-bvh-0.9.5.tgz
Vendored file: three-mesh-bvh.js (MeshBVH and acceleratedRaycast ES module bundle).
License: MIT (see THREE-MESH-BVH-LICENSE.txt).
To regenerate, install three-mesh-bvh@0.9.5 and esbuild@0.25.12 in a development directory. Bundle an entry containing export { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh'; with --bundle --format=esm --minify --alias:three=/vendor/three.module.js --external:/vendor/three.module.js. Change the resulting /vendor/three.module.js import to ./three.module.js, then copy to static/vendor/.

daisyUI 5.8.3 and Tailwind CSS 4.3.5
Source packages: https://registry.npmjs.org/daisyui/-/daisyui-5.8.3.tgz and https://registry.npmjs.org/tailwindcss/-/tailwindcss-4.3.5.tgz
Vendored stylesheet: daisyui-workshop.css, generated from ui/workshop-components.css
Licenses: MIT (see DAISYUI-LICENSE.txt and TAILWIND-LICENSE.txt)
To regenerate, install daisyui@5.8.3, tailwindcss@4.3.5 and @tailwindcss/cli@4.3.5 in a development directory. Copy ui/workshop-components.css into that directory and run npx tailwindcss -i workshop-components.css -o daisyui-workshop.css --minify. Copy the result to static/vendor/.
