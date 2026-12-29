// 只导出用到的部分，打成普通脚本，file:// 双击也能加载。改动后执行 npm run vendor
export {
  REVISION, WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, InstancedMesh, Sprite,
  BufferGeometry, InstancedBufferGeometry, BufferAttribute, InstancedBufferAttribute,
  SphereGeometry, CylinderGeometry, ConeGeometry, TorusGeometry, TubeGeometry, PlaneGeometry, CircleGeometry, CapsuleGeometry, BoxGeometry, CatmullRomCurve3,
  MeshLambertMaterial, MeshBasicMaterial, MeshDepthMaterial, ShaderMaterial, SpriteMaterial, CanvasTexture,
  DirectionalLight, HemisphereLight, Color, Vector2, Vector3, Matrix4, Quaternion,
  PCFShadowMap, SRGBColorSpace, NoToneMapping, DoubleSide, DynamicDrawUsage, RGBADepthPacking
} from 'three';
export { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
