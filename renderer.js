"use strict";

function createSurfRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  const hardwareLow = (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4)
    || (navigator.deviceMemory > 0 && navigator.deviceMemory <= 4);
  let lowQuality = state.graphicsQuality === "low" || (state.graphicsQuality === "auto" && hardwareLow);
  canvas.dataset.effectsQuality = lowQuality ? "reduced" : "standard";
  renderer.setClearColor(0x9bc4c4);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, .05, 700);
  const refraction = new THREE.WebGLRenderTarget(1, 1);
  const resolution = new THREE.Vector2(1, 1);
  const ambient = new THREE.HemisphereLight(0xc5eee8, 0x174c59, 2);
  scene.add(ambient);
  scene.fog = new THREE.FogExp2(0x235b61, 0);
  const sun = new THREE.DirectionalLight(0xffedc9, 2);
  sun.position.set(45, 100, -55);
  scene.add(sun);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(480, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uSky: { value: new THREE.Color(LOCATIONS[state.location].sky) } },
    vertexShader: "varying vec3 vDir; void main(){vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
    fragmentShader: `uniform vec3 uSky; varying vec3 vDir;
      void main() {
        vec3 d=normalize(vDir);
        float h=smoothstep(-.08,.65,d.y);
        vec3 color=mix(mix(uSky,vec3(.8,.85,.77),.45),uSky*.7,h);
        float glow=pow(max(dot(d,normalize(vec3(.36,.83,-.42))),0.0),24.0);
        color+=vec3(.25,.20,.12)*glow;
        gl_FragColor=vec4(color,1.0);
      }`
  }));
  scene.add(sky);

  const normalData = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const i = (y * 64 + x) * 4;
      normalData[i] = 128 + Math.round(34 * Math.sin(x * Math.PI / 8 + Math.sin(y * Math.PI / 16)));
      normalData[i + 1] = 128 + Math.round(34 * Math.cos(y * Math.PI / 8 + Math.sin(x * Math.PI / 16)));
      normalData[i + 2] = 244;
      normalData[i + 3] = 255;
    }
  }
  const normalMap = new THREE.DataTexture(normalData, 64, 64);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.magFilter = normalMap.minFilter = THREE.LinearFilter;
  normalMap.needsUpdate = true;
  const waterMaterial = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uNormal: { value: normalMap },
      uDeep: { value: new THREE.Color(LOCATIONS[state.location].deep) }, uLit: { value: new THREE.Color(LOCATIONS[state.location].light) },
      uScene: { value: refraction.texture }, uResolution: { value: resolution } },
    vertexShader: `attribute float foam; attribute float thickness;
      varying vec3 vWorld; varying vec3 vNormal; varying float vFoam; varying float vThickness;
      void main() {
        vec4 world=modelMatrix*vec4(position,1.0);
        vWorld=world.xyz; vNormal=normalize(mat3(modelMatrix)*normal); vFoam=foam; vThickness=thickness;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `uniform float uTime; uniform sampler2D uNormal; uniform sampler2D uScene; uniform vec2 uResolution; uniform vec3 uDeep; uniform vec3 uLit;
      varying vec3 vWorld; varying vec3 vNormal; varying float vFoam; varying float vThickness;
      void main() {
        vec2 n1=texture2D(uNormal,vWorld.xz*.035+vec2(uTime*.012,-uTime*.009)).rg*2.0-1.0;
        vec2 n2=texture2D(uNormal,vWorld.xz*.075+vec2(-uTime*.008,uTime*.013)).rg*2.0-1.0;
        vec3 detail=vec3(n1.x+n2.x,0.0,n1.y+n2.y);
        vec3 n=normalize(vNormal+(detail-vNormal*dot(detail,vNormal))*.18);
        vec3 viewDir=normalize(cameraPosition-vWorld);
        if(dot(n,viewDir)<0.0) n=-n;
        float fresnel=.02+.98*pow(1.0-max(dot(n,viewDir),0.0),5.0);
        vec3 reflected=reflect(-viewDir,n);
        vec3 sunDir=normalize(vec3(.36,.83,-.42));
        vec3 sky=mix(vec3(.61,.76,.72),vec3(.27,.53,.65),smoothstep(-.15,.7,reflected.y));
        float sun=pow(max(dot(reflected,sunDir),0.0),90.0);
        float glint=pow(max(dot(reflected,sunDir),0.0),350.0);
        float crest=smoothstep(2.4,7.8,vWorld.y);
        float ripples=.5+.5*sin(vWorld.x*.45+vWorld.z*.32+uTime*1.6+n1.x*2.0);
        vec3 deep=uDeep;
        vec3 lit=uLit;
        float thin=exp(-max(vThickness,0.0)*.7);
        float backlight=pow(max(dot(-viewDir,sunDir),0.0),2.0)*crest*thin;
        vec3 water=mix(deep,lit,clamp(crest*.5+ripples*.12+thin*.2,0.0,1.0));
        water+=lit*backlight*.7;
        water=mix(water,sky,.1+fresnel*.65)+vec3(1.0,.90,.70)*(sun*.5+glint*.65);
        float foam=clamp(vFoam*(.78+.22*ripples),0.0,.88);
        vec2 screen=gl_FragCoord.xy/uResolution;
        vec2 refractOffset=(n.xz+n1*.15)*.012*(1.0-fresnel);
        vec3 behind=texture2D(uScene,clamp(screen+refractOffset,0.001,0.999)).rgb;
        float transmission=.42*thin*(1.0-fresnel)*(1.0-foam);
        water=mix(water,behind*mix(vec3(.35,.68,.7),vec3(.7,.95,.9),thin),transmission);
        water=mix(water,vec3(.72,.86,.81),foam);
        float fog=smoothstep(90.0,310.0,length(cameraPosition-vWorld));
        water=mix(water,vec3(.47,.67,.67),fog*.75);
        gl_FragColor=vec4(water,1.0);
      }`
  });
  let coastline = null;
  function setLocation(location) {
    const profile = LOCATIONS[location];
    sky.material.uniforms.uSky.value.setHex(profile.sky);
    waterMaterial.uniforms.uDeep.value.setHex(profile.deep);
    waterMaterial.uniforms.uLit.value.setHex(profile.light);
    if (coastline) {
      scene.remove(coastline);
      coastline.traverse(item => { if (item.geometry) item.geometry.dispose(); if (item.material) item.material.dispose(); });
    }
    coastline = new THREE.Group();
    const material = new THREE.MeshStandardMaterial({ color: profile.land, roughness: 1 });
    if (location === "ranch") {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(320, 8, 5), material);
      wall.position.set(0, 3, 155); coastline.add(wall);
    } else {
      for (let i = 0; i < 7; i++) {
        const height = (location === "nazare" ? 48 : location === "teahupoo" ? 36 : 20) * (1 + .3 * Math.sin(i * 3));
        const hill = new THREE.Mesh(new THREE.ConeGeometry(32, height, 6), material.clone());
        hill.position.set((i - 3) * 46, height / 2 - 3, 185 + 10 * Math.sin(i));
        coastline.add(hill);
      }
      material.dispose();
    }
    scene.add(coastline);
  }
  setLocation(state.location);

  function grid(columns, rows) {
    const geometry = new THREE.BufferGeometry();
    const count = (columns + 1) * (rows + 1);
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("foam", new THREE.BufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("thickness", new THREE.BufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage));
    const indices = [];
    for (let x = 0; x < columns; x++) for (let y = 0; y < rows; y++) {
      const a = x * (rows + 1) + y, b = a + rows + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
    geometry.setIndex(indices);
    const mesh = new THREE.Mesh(geometry, waterMaterial);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { geometry, mesh, columns, rows };
  }
  function writeGrid(grid, sampler) {
    const position = grid.geometry.attributes.position;
    const foam = grid.geometry.attributes.foam;
    const thickness = grid.geometry.attributes.thickness;
    for (let i = 0; i <= grid.columns; i++) {
      for (let j = 0; j <= grid.rows; j++) {
        const index = i * (grid.rows + 1) + j;
        const point = sampler(i, j);
        position.setXYZ(index, point.x, point.y, point.z);
        foam.setX(index, point.foam || 0);
        thickness.setX(index, point.thickness === undefined ? 4 : point.thickness);
      }
    }
    position.needsUpdate = true;
    foam.needsUpdate = true;
    thickness.needsUpdate = true;
    grid.geometry.computeVertexNormals();
  }
  const ocean = grid(90, 90);
  const waves = Array.from({ length: 3 }, () => ({
    face: grid(72, 36), lip: grid(72, 20), outer: grid(72, 20), rim: grid(72, 1)
  }));
  const waterMeshes = [ocean.mesh, ...waves.flatMap(wave => [wave.face.mesh, wave.lip.mesh, wave.outer.mesh, wave.rim.mesh])];
  function updateWater() {
    writeGrid(ocean, (i, j) => {
      const x = state.x + (i / ocean.columns - .5) * 260;
      const z = state.z + (j / ocean.rows - .5) * 260;
      return { x, z, y: waterChop(x, z) - .04 };
    });
    const nearest = Math.round((state.z - state.time * WAVE_SPEED - WAVE_ORIGIN) / WAVE_SPACING);
    waves.forEach((wave, slot) => {
      const index = nearest + slot - 1;
      const columns = Array.from({ length: wave.face.columns + 1 }, (_, i) => {
        const x = state.x + (i / wave.face.columns - .5) * 180;
        return { x, section: waveSection(index, x), center: waveCenter(index, x),
          roll: Math.sin(x * .16 - state.time * 1.3 + index),
          thickness: LOCATIONS[state.location].thickness * (1 + .1 * waveVariation(index, 8)) + .15 * Math.sin(x * .12 - state.time) };
      });
      const sample = (i, j, surface) => {
        const { x, section, center, roll } = columns[i];
        const lip = surface !== "face";
        const t = surface === "rim" ? 1 : j / wave.lip.rows;
        let distance, y, thickness = 0;
        if (lip) {
          distance = lipDistance(t, section);
          y = lipHeight(t, roll, section);
          if (surface === "outer" || (surface === "rim" && j === 1)) {
            thickness = section.curl * Math.sin(t * Math.PI / 2) * columns[i].thickness
              * (1 + .3 * Math.sin(Math.PI * t));
            y += thickness;
            distance -= thickness * .3;
          }
        } else {
          const faceT = j / wave.face.rows;
          distance = faceT <= .7 ? FACE_WIDTH * (1 - faceT / .7) : -12 * ((faceT - .7) / .3);
          y = waveFaceHeight(distance, section);
        }
        const z = center + distance;
        const opticalThickness = lip ? .3 + columns[i].thickness * (.35 + .65 * Math.sin(t * Math.PI / 2))
          : 1.4 + Math.max(0, section.height - y) * .38;
        return { x, z, y: y + waterChop(x, z) * (1 + section.foam), thickness: opticalThickness,
          foam: clamp(section.foam * .8 + (lip ? section.curl * smoothstep(.72, 1, t) * .27 : 0), 0, 1) };
      };
      writeGrid(wave.face, (i, j) => sample(i, j, "face"));
      writeGrid(wave.lip, (i, j) => sample(i, j, "lip"));
      writeGrid(wave.outer, (i, j) => sample(i, j, "outer"));
      writeGrid(wave.rim, (i, j) => sample(i, j, "rim"));
    });
    waterMaterial.uniforms.uTime.value = state.time;
  }

  const rider = new THREE.Group();
  const board = new THREE.Group();
  const body = new THREE.Group();
  const fallbackBody = new THREE.Group();
  const modelRoot = new THREE.Group();
  body.add(fallbackBody, modelRoot);
  rider.add(board, body);
  scene.add(rider);
  const shadowPixels = new Uint8Array(32 * 32 * 4);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const offset = (y * 32 + x) * 4;
    const distance = Math.hypot((x - 15.5) / 15.5, (y - 15.5) / 15.5);
    shadowPixels[offset] = 4;
    shadowPixels[offset + 1] = 32;
    shadowPixels[offset + 2] = 37;
    shadowPixels[offset + 3] = Math.round(115 * Math.pow(Math.max(0, 1 - distance), 2));
  }
  const shadowTexture = new THREE.DataTexture(shadowPixels, 32, 32);
  shadowTexture.needsUpdate = true;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.8),
    new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  scene.add(shadow);
  const suit = new THREE.MeshStandardMaterial({ color: surferStyle.color, roughness: .82 });
  const suitDark = new THREE.MeshStandardMaterial({ color: surferStyle.panel, roughness: .84 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xb98c73, roughness: .78 });
  const hair = new THREE.MeshStandardMaterial({ color: 0x49382f, roughness: 1 });
  let boardModel = makeBoard(state.board);
  board.add(boardModel);
  const leashGeometry = new THREE.BufferGeometry();
  const leashPositions = new THREE.BufferAttribute(new Float32Array(16 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  leashGeometry.setAttribute("position", leashPositions);
  const leash = new THREE.Line(leashGeometry, new THREE.LineBasicMaterial({ color: 0x254244 }));
  leash.frustumCulled = false;
  rider.add(leash);
  const sphere = new THREE.SphereGeometry(1, 10, 7);
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, 8);
  function ball(material, sx, sy, sz) {
    const mesh = new THREE.Mesh(sphere, material);
    mesh.scale.set(sx, sy, sz);
    fallbackBody.add(mesh);
    return mesh;
  }
  function limb(material) {
    const mesh = new THREE.Mesh(cylinder, material);
    fallbackBody.add(mesh);
    return mesh;
  }
  function placeLimb(mesh, a, b, radius) {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
    mesh.position.copy(start).add(end).multiplyScalar(.5);
    mesh.scale.set(radius, start.distanceTo(end), radius);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.sub(start).normalize());
  }
  const torso = limb(suit), hips = ball(suitDark, .17, .13, .12);
  const head = ball(skin, .105, .125, .09), hairCap = ball(hair, .108, .08, .094);
  const arms = Array.from({ length: 2 }, () => [limb(suit), limb(skin), ball(skin, .04, .045, .045)]);
  const legs = Array.from({ length: 2 }, () => [limb(suit), limb(suitDark), ball(suitDark, .075, .075, .075), limb(skin)]);
  let rig = null;
  const fullBodyMeshes = [], povLegMeshes = [];
  canvas.dataset.surferModel = "loading";
  function modelError(error) {
    canvas.dataset.surferModel = "failed";
    console.error("Could not load the rigged surfer model", error);
    notice("<b>Surfer model unavailable.</b>\nUSING THE SIMPLE BACKUP MODEL", 5);
  }
  try {
    const raw = atob(window.SURFER_GLB_BASE64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    delete window.SURFER_GLB_BASE64;
    new THREE.GLTFLoader().parse(bytes.buffer, "", gltf => {
      try {
        const names = ["pelvis", "spine_01", "spine_02", "spine_03", "head",
          "thigh_l", "calf_l", "foot_l", "ball_l", "thigh_r", "calf_r", "foot_r", "ball_r",
          "upperarm_l", "lowerarm_l", "hand_l", "upperarm_r", "lowerarm_r", "hand_r"];
        const bones = {};
        for (const name of names) {
          bones[name] = gltf.scene.getObjectByName(name);
          if (!bones[name]) throw new Error(`Missing surfer bone: ${name}`);
        }
        let skinned = 0;
        gltf.scene.traverse(mesh => {
          if (!mesh.isSkinnedMesh) return;
          skinned++;
          const positions = mesh.geometry.attributes.position;
          const colors = new Float32Array(positions.count * 3);
          const wetsuit = new THREE.Color(surferStyle.color), panel = new THREE.Color(surferStyle.panel);
          const skinColor = new THREE.Color("#bb8a70"), hairColor = new THREE.Color("#493c32");
          for (let i = 0; i < positions.count; i++) {
            const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
            const exposed = y > 1.47 || (Math.abs(x) > .43 && y > .93);
            const color = y > 1.62 && Math.abs(x) < .16 ? hairColor
              : exposed ? skinColor : Math.abs(x) > .22 || z < -.035 ? panel : wetsuit;
            colors[i * 3] = color.r; colors[i * 3 + 1] = color.g; colors[i * 3 + 2] = color.b;
          }
          mesh.geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
          mesh.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, metalness: 0, side: THREE.DoubleSide });
          mesh.frustumCulled = false;
          fullBodyMeshes.push(mesh);
        });
        if (!skinned) throw new Error("Surfer asset has no skinned mesh");
        for (const mesh of fullBodyMeshes) {
          const geometry = new THREE.BufferGeometry();
          for (const [name, attribute] of Object.entries(mesh.geometry.attributes)) geometry.setAttribute(name, attribute);
          const position = geometry.attributes.position;
          const skinIndex = geometry.attributes.skinIndex, skinWeight = geometry.attributes.skinWeight;
          const lowerBones = new Set(mesh.skeleton.bones.map((bone, index) =>
            /^(pelvis|thigh_|calf_|foot_|ball_)/.test(bone.name) ? index : -1));
          function lowerVertex(index) {
            let weight = 0;
            for (let component = 0; component < 4; component++) {
              if (lowerBones.has(skinIndex.getComponent(index, component))) weight += skinWeight.getComponent(index, component);
            }
            return weight > .5 && position.getY(index) <= 1.02;
          }
          const source = mesh.geometry.index;
          const indices = [];
          const count = source ? source.count : position.count;
          for (let i = 0; i + 2 < count; i += 3) {
            const a = source ? source.getX(i) : i;
            const b = source ? source.getX(i + 1) : i + 1;
            const c = source ? source.getX(i + 2) : i + 2;
            if (lowerVertex(a) && lowerVertex(b) && lowerVertex(c)) indices.push(a, b, c);
          }
          geometry.setIndex(indices);
          const lower = new THREE.SkinnedMesh(geometry, mesh.material);
          lower.userData.povLegs = true;
          lower.position.copy(mesh.position);
          lower.quaternion.copy(mesh.quaternion);
          lower.scale.copy(mesh.scale);
          lower.bind(mesh.skeleton, mesh.bindMatrix);
          lower.frustumCulled = false;
          mesh.parent.add(lower);
          povLegMeshes.push(lower);
        }
        modelRoot.add(gltf.scene);
        modelRoot.rotation.y = Math.PI / 2;
        rig = { bones, bind: Object.fromEntries(names.map(name => [name, bones[name].quaternion.clone()])) };
        fallbackBody.visible = false;
        canvas.dataset.surferModel = "ready";
      } catch (error) {
        modelError(error);
      }
    }, modelError);
  } catch (error) {
    modelError(error);
  }
  let poseCrouch = 0, poseTurn = 0, poseInstability = 0, poseAir = 0, rideBlend = 0, poseTime = null;
  const jointA = new THREE.Vector3(), jointB = new THREE.Vector3(), jointC = new THREE.Vector3();
  const vectorA = new THREE.Vector3(), vectorB = new THREE.Vector3(), bendVector = new THREE.Vector3();
  const kneeTarget = new THREE.Vector3(), limbTarget = new THREE.Vector3(), limbGoal = new THREE.Vector3();
  const handTarget = new THREE.Vector3(), handGoal = new THREE.Vector3(), elbowTarget = new THREE.Vector3();
  const torsoBend = new THREE.Vector3(), shadowNormal = new THREE.Vector3(), shadowAxis = new THREE.Vector3(0, 0, 1);
  const parentRotation = new THREE.Quaternion(), deltaRotation = new THREE.Quaternion(), jointRotation = new THREE.Quaternion();
  const proneRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  const standingRotation = new THREE.Quaternion(), standingEuler = new THREE.Euler();
  function alignJoint(joint, child, target) {
    joint.getWorldPosition(jointA);
    child.getWorldPosition(jointB);
    vectorA.subVectors(jointB, jointA).normalize();
    vectorB.subVectors(target, jointA).normalize();
    deltaRotation.setFromUnitVectors(vectorA, vectorB);
    joint.getWorldQuaternion(jointRotation);
    joint.parent.getWorldQuaternion(parentRotation).invert();
    joint.quaternion.copy(parentRotation.multiply(deltaRotation).multiply(jointRotation));
    joint.updateWorldMatrix(false, true);
  }
  function solveLimb(upper, lower, end, target, bend) {
    upper.getWorldPosition(jointA);
    lower.getWorldPosition(jointB);
    end.getWorldPosition(jointC);
    const l1 = jointA.distanceTo(jointB), l2 = jointB.distanceTo(jointC);
    const distance = clamp(jointA.distanceTo(target), .001, l1 + l2 - .001);
    const direction = vectorA.subVectors(target, jointA).normalize();
    const along = (l1 * l1 - l2 * l2 + distance * distance) / (2 * distance);
    bendVector.copy(bend).addScaledVector(direction, -bend.dot(direction)).normalize();
    const height = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    kneeTarget.copy(jointA).addScaledVector(direction, along).addScaledVector(bendVector, height);
    alignJoint(upper, lower, kneeTarget);
    alignJoint(lower, end, target);
  }
  function poseModel(crouch, turn, weight, wobble) {
    if (!rig) return;
    const b = rig.bones;
    for (const name in rig.bind) b[name].quaternion.copy(rig.bind[name]);
    modelRoot.position.set(wobble * .3 * rideBlend,
      (.36 - state.duck * .08) * (1 - rideBlend) + (-.12 - crouch * .2) * rideBlend,
      -.8 * (1 - rideBlend) + weight * .6 * rideBlend);
    standingRotation.setFromEuler(standingEuler.set(0, Math.PI / 2 + turn * .16, -turn * .13 + wobble * .3));
    modelRoot.quaternion.slerpQuaternions(proneRotation, standingRotation, rideBlend);
    b.spine_02.rotateY(-turn * .18 * rideBlend);
    b.spine_02.rotateZ((-turn * .11 + wobble) * rideBlend);
    b.spine_03.rotateX(weight * .45 * rideBlend);
    b.head.rotateY(clamp(-turn * .12 + state.barrelView * waveDirection(state.rideWave) * .1, -.22, .22) * rideBlend);
    b.head.rotateX(-poseAir * .08);
    rider.updateMatrixWorld(true);
    torsoBend.set(1, 0, 0).transformDirection(rider.matrixWorld);
    for (const side of [-1, 1]) {
      const suffix = side < 0 ? "l" : "r";
      b[`foot_${suffix}`].getWorldPosition(limbTarget);
      rider.localToWorld(limbGoal.set(side * .10, .105, side * .49));
      limbTarget.lerp(limbGoal, rideBlend);
      solveLimb(b[`thigh_${suffix}`], b[`calf_${suffix}`], b[`foot_${suffix}`], limbTarget, torsoBend);
      b[`ball_${suffix}`].getWorldPosition(limbTarget);
      rider.localToWorld(limbGoal.set(side * .10 + .14, .105, side * .49));
      limbTarget.lerp(limbGoal, rideBlend);
      alignJoint(b[`foot_${suffix}`], b[`ball_${suffix}`], limbTarget);
      const stroke = keys.has("KeyW") && !state.riding && state.duckDepth < .3 ? Math.sin(state.time * 7 + (side < 0 ? 0 : Math.PI)) * .2 : 0;
      const armSpread = .27 - state.tuck * .04 + Math.max(0, side * turn) * .1
        + poseInstability * .05 + poseAir * .2;
      handTarget.set(-side * (.38 - .12 * state.duck), .08, .3 + stroke + .2 * state.duck).lerp(
        handGoal.set(.08 - turn * .06 + wobble * .5, .76 - crouch * .13 + poseAir * .2,
          side * armSpread), rideBlend);
      rider.localToWorld(handTarget);
      elbowTarget.set(-side * .35, -.5, .15).lerp(
        handGoal.set(.1, -.4, side * .25), rideBlend).transformDirection(rider.matrixWorld);
      solveLimb(b[`upperarm_${suffix}`], b[`lowerarm_${suffix}`], b[`hand_${suffix}`], handTarget, elbowTarget);
    }
  }
  function updateRider() {
    const air = state.airborne > 0 ? Math.max(0, state.airHeight - waterHeight(state.x, state.z)) : 0;
    const surface = waterHeight(state.x, state.z);
    rider.position.set(state.x, surface + air + .12 - (state.riding ? 0 : state.duckDepth), state.z);
    const slopeX = (waterHeight(state.x + .1, state.z) - waterHeight(state.x - .1, state.z)) / .2;
    const slopeZ = (waterHeight(state.x, state.z + .1) - waterHeight(state.x, state.z - .1)) / .2;
    shadow.position.set(state.x, surface + .05, state.z);
    shadow.quaternion.setFromUnitVectors(shadowAxis, shadowNormal.set(-slopeX, 1, -slopeZ).normalize());
    shadow.scale.setScalar(1 + Math.min(air, 3) * .15);
    shadow.material.opacity = .8 / (1 + air);
    shadow.visible = state.riding && state.wipeoutTime <= 0;
    rider.rotation.order = "YXZ";
    const paddleRoll = Math.sin(state.time * 2.8) * .035 + (state.washRemaining > .1 ? Math.sin(state.time * 9) * .12 : 0);
    rider.rotation.set(state.riding ? -state.boardPitch : state.duckPitch, state.heading, state.riding ? state.boardRoll : paddleRoll);
    body.rotation.order = "YXZ";
    body.rotation.set(state.riding ? state.boardPitch * .55 : 0, 0, state.riding ? -state.boardRoll * .5 : 0);
    rider.visible = state.wipeoutTime <= 0;
    for (let i = 0; i < 16; i++) {
      const t = i / 15;
      const tail = -BOARD_TYPES[state.board.type].length * .43;
      leashPositions.setXYZ(i, .1 * (1 - t) + .08 * Math.sin(Math.PI * t + state.time * 2) * Math.sin(Math.PI * t),
        .12 - .12 * Math.sin(Math.PI * t), -.49 * (1 - t) + tail * t);
    }
    leashPositions.needsUpdate = true;
    body.visible = state.thirdPerson || state.riding;
    const flightFlex = state.airborne > 0
      ? .22 * smoothstep(.5, 5, -state.airVelocity) - .12 * smoothstep(.5, 4, state.airVelocity) : 0;
    const targetCrouch = state.riding
      ? clamp(state.bodyCrouch + flightFlex + Math.max(0, state.weightShift) * .06, 0, 1) : .8;
    const poseDt = poseTime === null ? 1 : state.time - poseTime;
    poseTime = state.time;
    if (poseDt < 0 || poseDt > .2) {
      poseCrouch = targetCrouch;
      poseTurn = state.riding ? state.boardLean : 0;
      poseInstability = state.riding ? state.imbalance : 0;
      poseAir = state.airborne > 0 ? 1 : 0;
      rideBlend = state.riding ? 1 : 0;
    } else if (poseDt > 0) {
      poseCrouch += (targetCrouch - poseCrouch) * (1 - Math.exp(-poseDt * 10));
      poseTurn += ((state.riding ? state.boardLean : 0) - poseTurn) * (1 - Math.exp(-poseDt * 6));
      poseInstability += ((state.riding ? state.imbalance : 0) - poseInstability) * (1 - Math.exp(-poseDt * 4));
      poseAir += ((state.airborne > 0 ? 1 : 0) - poseAir) * (1 - Math.exp(-poseDt * 5));
      rideBlend += ((state.riding ? 1 : 0) - rideBlend) * (1 - Math.exp(-poseDt * 5));
    }
    const crouch = poseCrouch;
    const hipHeight = state.riding ? .90 - crouch * .25 : .25;
    const shoulderHeight = state.riding ? 1.43 - crouch * .43 : .36;
    const weight = state.weightShift * .09 + state.pump.compression * .045, turn = poseTurn;
    const wobble = Math.sin(state.time * 3.4) * (poseInstability * .045 + Math.abs(turn) * .012);
    const hip = [0, hipHeight, -.04 + weight];
    const shoulders = [-turn * .08 + wobble, shoulderHeight, state.riding ? .10 + weight * 1.5 : .48];
    modelRoot.visible = !!rig;
    fallbackBody.visible = !rig;
    for (const mesh of fullBodyMeshes) mesh.visible = state.thirdPerson;
    for (const mesh of povLegMeshes) mesh.visible = !state.thirdPerson && state.riding;
    torso.visible = hips.visible = head.visible = hairCap.visible = state.thirdPerson;
    for (const arm of arms) for (const part of arm) part.visible = state.thirdPerson;
    poseModel(crouch, turn, weight, wobble);
    if (!fallbackBody.visible) return;
    placeLimb(torso, hip, shoulders, .16);
    hips.position.set(...hip);
    head.position.set(shoulders[0], shoulderHeight + .23, shoulders[2] + .04);
    hairCap.position.set(shoulders[0], shoulderHeight + .29, shoulders[2] + .04);
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      const ankle = [side * .13, .12, side < 0 ? -.57 : .53];
      const joint = [side * .095, hipHeight, hip[2]];
      const knee = [side * .16, (hipHeight + .12) / 2 + .12, (hip[2] + ankle[2]) / 2 + .15];
      placeLimb(legs[i][0], joint, knee, .085);
      placeLimb(legs[i][1], knee, ankle, .06);
      legs[i][2].position.set(...knee);
      placeLimb(legs[i][3], [ankle[0], .1, ankle[2] - .1], [ankle[0], .1, ankle[2] + .1], .05);
      const shoulder = [shoulders[0] + side * .17, shoulderHeight - .04, shoulders[2] + side * turn * .08];
      const elbow = [side * (.24 + poseInstability * .03 + poseAir * .08) - turn * .05 + wobble, shoulderHeight - .26, shoulders[2] + side * .08];
      const paddle = !state.riding && keys.has("KeyW") ? Math.sin(state.time * 7) * side * .32 : 0;
      const hand = [side * (.28 + Math.max(0, side * turn) * .1 + poseAir * .2) - turn * .06 + wobble,
        shoulderHeight - .55 + poseAir * .2, shoulders[2] + side * .12 + paddle];
      placeLimb(arms[i][0], shoulder, elbow, .055);
      placeLimb(arms[i][1], elbow, hand, .043);
      arms[i][2].position.set(...hand);
    }
  }

  const foamPixels = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const dx = (x - 31.5) / 31.5, dy = (y - 31.5) / 31.5;
    const radius = Math.hypot(dx, dy), i = (y * 64 + x) * 4;
    const noise = .55 + .2 * Math.sin(x * .8 + Math.sin(y * .31)) * Math.cos(y * .57)
      + .15 * Math.sin(x * .21 + y * .43);
    foamPixels[i] = 217; foamPixels[i + 1] = 242; foamPixels[i + 2] = 231;
    foamPixels[i + 3] = Math.round(255 * clamp((1 - radius) * 2, 0, 1) * clamp(noise, 0, 1));
  }
  const foamTexture = new THREE.DataTexture(foamPixels, 64, 64);
  foamTexture.magFilter = foamTexture.minFilter = THREE.LinearFilter;
  foamTexture.needsUpdate = true;
  const wakeGeometry = new THREE.PlaneGeometry(1, 1);
  let wakeCopies = lowQuality ? 2 : 3;
  const wakeCapacity = 64 * 3;
  const wakeOpacity = new THREE.InstancedBufferAttribute(new Float32Array(wakeCapacity), 1).setUsage(THREE.DynamicDrawUsage);
  wakeGeometry.setAttribute("instanceOpacity", wakeOpacity);
  const wakeMaterial = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false,
    uniforms: { uFoam: { value: foamTexture } },
    vertexShader: `attribute float instanceOpacity; varying vec2 vUv; varying float vOpacity;
      void main() { vUv=uv; vOpacity=instanceOpacity;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform sampler2D uFoam; varying vec2 vUv; varying float vOpacity;
      void main() { vec4 foam=texture2D(uFoam,vUv); gl_FragColor=vec4(foam.rgb,foam.a*vOpacity); }`
  });
  const wake = new THREE.InstancedMesh(wakeGeometry, wakeMaterial, wakeCapacity);
  wake.name = "board-wake";
  wake.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  wake.frustumCulled = false;
  wake.renderOrder = 2;
  scene.add(wake);
  const wakeObject = new THREE.Object3D();
  const wakeNormal = new THREE.Vector3(), planeNormal = new THREE.Vector3(0, 0, 1);
  function updateWake() {
    wake.count = wakeTrail.length * wakeCopies;
    for (let i = 0; i < wakeTrail.length; i++) {
      const point = wakeTrail[i], age = state.time - point.time;
      const fade = clamp(1 - age / 4.2, 0, 1);
      for (let j = 0; j < wakeCopies; j++) {
        const side = (j - (wakeCopies - 1) / 2) * (.15 + point.turn * .12);
        const x = point.x + Math.cos(point.heading) * side;
        const z = waveCenter(point.wave, x) + point.distance - Math.sin(point.heading) * side;
        const h = waterHeight(x, z);
        const sx = (waterHeight(x + .1, z) - waterHeight(x - .1, z)) / .2;
        const sz = (waterHeight(x, z + .1) - waterHeight(x, z - .1)) / .2;
        wakeNormal.set(-sx, 1, -sz).normalize();
        wakeObject.position.set(x, h + .09, z);
        wakeObject.quaternion.setFromUnitVectors(planeNormal, wakeNormal);
        wakeObject.rotateZ(point.heading + j * 1.8);
        const width = (.3 + point.speed * .025 + point.turn * .22) * (.65 + fade * .35);
        wakeObject.scale.set(width, width * (1.3 + j * .15), 1);
        wakeObject.updateMatrix();
        const index = i * wakeCopies + j;
        wake.setMatrixAt(index, wakeObject.matrix);
        wakeOpacity.setX(index, fade * (.46 + Math.min(point.turn, 1) * .28));
      }
    }
    wake.instanceMatrix.needsUpdate = true;
    wakeOpacity.needsUpdate = true;
  }
  const particleCapacity = 900;
  let particleLimit = lowQuality ? 480 : particleCapacity;
  const particleAge = new Float32Array(particleCapacity).fill(-1);
  const particleLife = new Float32Array(particleCapacity);
  const particleVelocity = new Float32Array(particleCapacity * 3);
  const particleBaseOpacity = new Float32Array(particleCapacity);
  const sprayGeometry = new THREE.BufferGeometry();
  const sprayPosition = new THREE.BufferAttribute(new Float32Array(particleCapacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const spraySize = new THREE.BufferAttribute(new Float32Array(particleCapacity), 1).setUsage(THREE.DynamicDrawUsage);
  const sprayOpacity = new THREE.BufferAttribute(new Float32Array(particleCapacity), 1).setUsage(THREE.DynamicDrawUsage);
  const sprayKind = new THREE.BufferAttribute(new Float32Array(particleCapacity), 1).setUsage(THREE.DynamicDrawUsage);
  sprayGeometry.setAttribute("position", sprayPosition);
  sprayGeometry.setAttribute("aSize", spraySize);
  sprayGeometry.setAttribute("aOpacity", sprayOpacity);
  sprayGeometry.setAttribute("aKind", sprayKind);
  sprayGeometry.setDrawRange(0, particleLimit);
  const sprayMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uFocal: { value: 400 } },
    vertexShader: `attribute float aSize; attribute float aOpacity; attribute float aKind; uniform float uFocal;
      varying float vOpacity; varying float vLight; varying float vShape; varying float vKind;
      void main() { vec4 mv=modelViewMatrix*vec4(position,1.0); vOpacity=aOpacity;
        vLight=clamp(.65+position.y*.025,.65,1.0);
        vShape=aSize*53.0; vKind=aKind;
        gl_PointSize=clamp(aSize*uFocal/max(.1,-mv.z),1.0,60.0);
        gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying float vOpacity; varying float vLight; varying float vShape; varying float vKind;
      void main() { vec2 p=gl_PointCoord*2.0-1.0;
        p.x=p.x*(.85+.15*sin(vShape))+.08*sin(p.y*8.0+vShape); float r=length(p);
        float edge=1.0-smoothstep(.65,1.0,r);
        float mist=1.0-smoothstep(0.0,1.0,r);
        float rim=smoothstep(.35,.85,r)*edge;
        float sparkle=pow(max(0.0,1.0-length(p-vec2(-.3,.3))*2.0),4.0);
        float alpha=mix(edge*(.28+rim*.65+sparkle),mist,vKind)*vOpacity;
        if(alpha<.005) discard;
        vec3 water=mix(vec3(.46,.72,.76),vec3(.94,1.0,.94),clamp(vLight*.35+rim*.3+sparkle*.8,0.0,1.0));
        gl_FragColor=vec4(mix(water,vec3(.79,.91,.89),vKind),alpha); }`
  });
  const spray = new THREE.Points(sprayGeometry, sprayMaterial);
  spray.name = "board-spray";
  spray.frustumCulled = false;
  spray.renderOrder = 3;
  scene.add(spray);
  let particleCursor = 0, particleTime = null, emitCarry = 0, waveEmitCarry = 0, lastSnap = null, randomSeed = 193871;
  const seenSplashes = new WeakSet();
  const bubbleGeometry = new THREE.BufferGeometry();
  const bubblePosition = new THREE.BufferAttribute(new Float32Array(48 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  bubbleGeometry.setAttribute("position", bubblePosition);
  const bubbles = new THREE.Points(bubbleGeometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `varying float vDepth; void main() {
      vec4 mv=modelViewMatrix*vec4(position,1.0); vDepth=-mv.z;
      gl_PointSize=clamp(22.0/max(.3,-mv.z),2.0,12.0); gl_Position=projectionMatrix*mv;
    }`,
    fragmentShader: `varying float vDepth; void main() {
      vec2 p=gl_PointCoord*2.0-1.0; float r=length(p);
      float edge=(1.0-smoothstep(.72,1.0,r))*smoothstep(.35,.8,r);
      float glint=pow(max(0.0,1.0-length(p-vec2(-.35,.35))*2.0),4.0);
      float alpha=(edge*.45+glint*.65)*clamp(1.0-vDepth/25.0,0.0,1.0);
      if(alpha<.01) discard; gl_FragColor=vec4(.75,.95,.94,alpha);
    }`
  }));
  bubbles.frustumCulled = false;
  scene.add(bubbles);
  function updateBubbles() {
    bubbles.visible = !state.riding && state.duckDepth > .35;
    if (!bubbles.visible) return;
    const surface = waterHeight(state.x, state.z);
    for (let i = 0; i < 48; i++) {
      const phase = (state.time * .65 + i * .38197) % 1;
      const angle = i * 2.399 + state.time * .25;
      const radius = .15 + (i % 7) * .11 + phase * .1;
      bubblePosition.setXYZ(i, state.x + Math.cos(angle) * radius,
        surface - .08 - (1 - phase) * Math.max(.1, state.duckDepth - .1),
        state.z + Math.sin(angle) * radius);
    }
    bubblePosition.needsUpdate = true;
  }
  function random() {
    randomSeed = (Math.imul(randomSeed, 1664525) + 1013904223) >>> 0;
    return randomSeed / 4294967296;
  }
  function emitSpray(origin, strength, count, direction, impact) {
    const sin = Math.sin(origin.heading || 0), cos = Math.cos(origin.heading || 0);
    const sideSign = direction || 1;
    for (let i = 0; i < count; i++) {
      const slot = particleCursor++ % particleLimit, k = slot * 3;
      const spread = random(), mist = random() < .28;
      const side = -sideSign * (.23 + random() * .08);
      const back = impact ? (random() - .5) * .5 : .6 + random() * .4;
      const x = origin.x - sin * back + cos * side;
      const z = origin.z - cos * back - sin * side;
      const sideways = (impact ? (random() * 2 - 1) : -sideSign * (.35 + spread)) * (1.2 + strength * 3.4);
      const backward = impact ? (random() * 2 - 1) * 2 : (.5 + random() * 1.8) * strength;
      const vx = -sin * backward + cos * sideways;
      const vz = -cos * backward - sin * sideways;
      sprayPosition.setXYZ(slot, x, (origin.crest ? origin.y : waterHeight(x, z)) + .05 + random() * .14, z);
      particleVelocity[k] = vx;
      particleVelocity[k + 1] = .7 + random() * (2 + strength * 4);
      particleVelocity[k + 2] = vz + WAVE_SPEED;
      particleAge[slot] = 0;
      particleLife[slot] = .45 + random() * (mist ? .75 : 1.2);
      spraySize.setX(slot, mist ? .35 + random() * .6 : .045 + random() * .18);
      particleBaseOpacity[slot] = mist ? .12 + random() * .13 : .4 + random() * .4;
      sprayKind.setX(slot, mist ? 1 : 0);
    }
  }
  function updateSpray() {
    let dt = particleTime === null ? 0 : state.time - particleTime;
    particleTime = state.time;
    if (dt < 0 || dt > .2) { particleAge.fill(-1); sprayOpacity.array.fill(0); dt = 0; }
    if (dt <= 0) return;
    if (state.riding && state.airborne <= 0) {
      const lateral = Math.abs(state.yawRate) * state.rideSpeed;
      const rail = clamp(.35 + Math.abs(state.boardLean) * .85, 0, 1);
      const slip = state.travelHeading === null ? 0 : Math.abs(angleDistance(state.heading, state.travelHeading));
      const strength = clamp((lateral - 1.5) / 9 * rail + Math.sin(slip) ** 2 * state.rideSpeed * .035, 0, 1.4);
      emitCarry += strength * (lowQuality ? 175 : 310) * dt;
      const count = Math.floor(emitCarry);
      emitCarry -= count;
      if (count) emitSpray({ x: state.x, z: state.z, y: waterHeight(state.x, state.z),
        heading: state.heading }, strength, count, Math.sign(state.yawRate || state.boardLean), false);
    } else emitCarry = 0;
    const index = state.riding ? state.rideWave : nearestWave(state.x, state.z).index;
    const front = peelPosition(index);
    if (waveAge(index) > 0 && Math.abs(front - state.x) < 85) {
      waveEmitCarry += (lowQuality ? 15 : 24) * dt;
      const count = Math.floor(waveEmitCarry);
      waveEmitCarry -= count;
      if (count) {
        const direction = waveDirection(index);
        const x = front + direction * (.5 + random() * 5);
        const section = waveSection(index, x);
        const t = .85;
        const z = waveCenter(index, x) + lipDistance(t, section);
        const roll = Math.sin(x * .16 - state.time * 1.3 + index);
        const y = lipHeight(t, roll, section) + waterChop(x, z) * (1 + section.foam);
        emitSpray({ x, z, y, heading: 0, crest: true }, .7, count, 0, true);
      }
    } else waveEmitCarry = 0;
    for (const splash of boardSplashes) {
      if (!seenSplashes.has(splash)) {
        seenSplashes.add(splash);
        emitSpray({ ...splash, heading: state.heading }, splash.intensity,
          Math.round((45 + splash.intensity * 65) * (lowQuality ? .65 : 1)), 0, true);
      }
    }
    if (state.snapSpray > 0 && state.snapOrigin && state.snapOrigin !== lastSnap) {
      lastSnap = state.snapOrigin;
      const strength = clamp(state.snapOrigin.speed * state.snapOrigin.turn / 10, .45, 1.8);
      emitSpray(state.snapOrigin, strength, Math.round((180 + 150 * strength) * (lowQuality ? .65 : 1)), state.snapOrigin.direction, false);
    }
    const drag = Math.exp(-1.1 * dt);
    for (let i = 0; i < particleLimit; i++) {
      if (particleAge[i] < 0) continue;
      particleAge[i] += dt;
      const age = particleAge[i], life = particleLife[i], k = i * 3;
      let x = sprayPosition.array[k], y = sprayPosition.array[k + 1], z = sprayPosition.array[k + 2];
      const turbulence = Math.sin(i * 1.7 + age * 5) * .35 * dt;
      particleVelocity[k] = particleVelocity[k] * drag + turbulence;
      particleVelocity[k + 1] = particleVelocity[k + 1] * drag - 9.8 * dt;
      particleVelocity[k + 2] = WAVE_SPEED + (particleVelocity[k + 2] - WAVE_SPEED) * drag + Math.cos(i * 1.3 + age * 4) * .25 * dt;
      x += particleVelocity[k] * dt; y += particleVelocity[k + 1] * dt; z += particleVelocity[k + 2] * dt;
      if (age >= life || (particleVelocity[k + 1] < 0 && y <= waterHeight(x, z))) {
        particleAge[i] = -1;
        sprayOpacity.setX(i, 0);
      } else {
        sprayPosition.setXYZ(i, x, y, z);
        const distance = Math.hypot(x - camera.position.x, z - camera.position.z);
        const nearFade = state.thirdPerson ? 1 : smoothstep(.3, 1.4, distance);
        sprayOpacity.setX(i, distance < 95 ? particleBaseOpacity[i] * Math.min(1, age * 12) * (1 - age / life) * nearFade : 0);
      }
    }
    sprayPosition.needsUpdate = true;
    spraySize.needsUpdate = true;
    sprayOpacity.needsUpdate = true;
    sprayKind.needsUpdate = true;
    sprayMaterial.uniforms.uFocal.value = state.height * renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  }
  const eyeWorld = new THREE.Vector3();
  let eyeOffsetX = 0, eyeOffsetY = 0, eyeOffsetZ = 0, eyeTime = null, cameraTilt = 0;
  return {
    setLocation,
    setQuality(quality) {
      lowQuality = quality === "low" || (quality === "auto" && hardwareLow);
      canvas.dataset.effectsQuality = lowQuality ? "reduced" : "standard";
      wakeCopies = lowQuality ? 2 : 3;
      particleLimit = lowQuality ? 480 : particleCapacity;
      particleAge.fill(-1, particleLimit);
      sprayOpacity.array.fill(0, particleLimit);
      sprayOpacity.needsUpdate = true;
      sprayGeometry.setDrawRange(0, particleLimit);
    },
    setBoard(config) {
      board.remove(boardModel);
      boardModel.userData.dispose();
      boardModel = makeBoard(config);
      board.add(boardModel);
    },
    setSurferStyle(style) {
      suit.color.set(style.color); suitDark.color.set(style.panel);
      modelRoot.traverse(mesh => {
        if (!mesh.isSkinnedMesh || mesh.userData.povLegs) return;
        const positions = mesh.geometry.attributes.position, colors = mesh.geometry.attributes.color;
        const wetsuit = new THREE.Color(style.color), panel = new THREE.Color(style.panel);
        const skinColor = new THREE.Color("#bb8a70"), hairColor = new THREE.Color("#493c32");
        for (let i = 0; i < positions.count; i++) {
          const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
          const exposed = y > 1.47 || (Math.abs(x) > .43 && y > .93);
          const color = y > 1.62 && Math.abs(x) < .16 ? hairColor
            : exposed ? skinColor : Math.abs(x) > .22 || z < -.035 ? panel : wetsuit;
          colors.setXYZ(i, color.r, color.g, color.b);
        }
        colors.needsUpdate = true;
      });
    },
    resize(width, height, dpr) {
      renderer.setPixelRatio(lowQuality ? Math.min(dpr, 1) : dpr);
      renderer.setSize(width, height, false);
      renderer.getDrawingBufferSize(resolution);
      refraction.setSize(Math.max(1, Math.floor(resolution.x / 2)), Math.max(1, Math.floor(resolution.y / 2)));
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    },
    render(view) {
      updateRider();
      const dt = eyeTime === null ? 0 : clamp(state.time - eyeTime, 0, .05);
      eyeTime = state.time;
      if (!state.thirdPerson && state.riding && state.wipeoutTime <= 0 && rig) {
        rig.bones.head.getWorldPosition(eyeWorld);
        const blend = 1 - Math.exp(-dt * 10);
        const dx = clamp(eyeWorld.x - state.x, -.3, .3);
        const dz = clamp(eyeWorld.z - state.z, -.3, .3);
        eyeOffsetX += (dx - eyeOffsetX) * blend;
        eyeOffsetZ += (dz - eyeOffsetZ) * blend;
        eyeOffsetY += (clamp(eyeWorld.y - view.y, -.2, .2) - eyeOffsetY) * blend;
        const x = view.x + eyeOffsetX, z = view.z + eyeOffsetZ;
        const inBarrel = insideBarrel();
        const roof = inBarrel ? cameraBarrelRoof(x, z) : null;
        if (!inBarrel || (roof !== null && roof > waterHeight(x, z) + .4)) {
          view.x = x; view.z = z;
          const floor = waterHeight(x, z) + .22;
          view.y = Math.max(floor, view.y + eyeOffsetY);
          if (roof !== null) view.y = Math.min(view.y, roof - .15);
        }
      } else {
        eyeOffsetX = eyeOffsetY = eyeOffsetZ = 0;
      }
      camera.position.set(view.x, view.y, view.z);
      const submerged = clamp((waterHeight(view.x, view.z) - view.y) / 1.2, 0, 1);
      ambient.intensity = 2 - submerged * .35;
      sun.intensity = 2 - submerged * .9;
      scene.fog.density = submerged * .035;
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(state.height / (2 * view.focal)));
      camera.updateProjectionMatrix();
      camera.lookAt(view.x + Math.sin(view.angle), view.y - (state.height * .5 - view.horizon) / view.focal, view.z + Math.cos(view.angle));
      const tiltTarget = state.riding && state.wipeoutTime <= 0
        ? clamp(-state.boardRoll * .14 - state.yawRate * .025, -.1, .1) * (state.reducedCameraTilt ? .25 : 1) : 0;
      cameraTilt += (tiltTarget - cameraTilt) * (1 - Math.exp(-dt * 6));
      camera.rotateZ(cameraTilt);
      sky.position.copy(camera.position);
      updateWater();
      updateBubbles();
      updateWake();
      updateSpray();
      for (const mesh of waterMeshes) mesh.visible = false;
      renderer.setRenderTarget(refraction);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      for (const mesh of waterMeshes) mesh.visible = true;
      renderer.render(scene, camera);
    }
  };
}
