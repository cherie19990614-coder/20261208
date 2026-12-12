// 宣告全域陣列儲存所有走路路人與騎腳踏車騎士
let movers = [];

// 宣告全域陣列儲存水面漂浮浮標等動態物件
let floatingProps = [];

// 宣告玩家角色控制物件參考
let playerMover = null;

// 宣告遠端多人玩家 3D 模型對照表（key 為玩家 id）
const remotePlayers = new Map();

// 宣告點擊目標光圈標記物件
let targetMarker = null;

// 宣告場景參考供即時重建玩家角色與遠端角色使用
let currentSceneRef = null;

// 宣告相機參考供 3D 座標投影至 2D p5.js 畫布使用
let currentCameraRef = null;

// 定義可行走陸地平台範圍（0: 後方大主島、1: 左前方半島、2: 右前方半島）
const WALKABLE_PLATFORMS = [
  { id: 0, minX: -7.8, maxX: 7.8, minZ: -16.2, maxZ: -3.2 },
  { id: 1, minX: -16.8, maxX: -4.8, minZ: 1.8, maxZ: 13.8 },
  { id: 2, minX: 4.8, maxX: 16.8, minZ: 1.8, maxZ: 13.8 }
];

// 定義三座微拱形木棧橋的走道參數（端點延伸至平台交界內，確保上下橋與陸地通行無阻）
const WALKABLE_BRIDGES = [
  { id: 0, fromIsland: 0, toIsland: 1, x1: -5.0, z1: -3.5, x2: -9.0, z2: 2.0, width: 3.4 },
  { id: 1, fromIsland: 0, toIsland: 2, x1: 5.0, z1: -3.5, x2: 9.0, z2: 2.0, width: 3.4 },
  { id: 2, fromIsland: 1, toIsland: 2, x1: -5.0, z1: 8.0, x2: 5.0, z2: 8.0, width: 3.2 }
];

// 定義 6 個集章點資料
const STAMP_SPOTS = [
  {
    id: 1,
    code: '01',
    name: '海風林蔭步道',
    islandId: 0,
    x: -4.0,
    z: -11.5,
    radius: 1.65,
    desc: '位於後方大主島西側的低多邊形樹林旁，微風吹過樹梢，是散步與歇腳的起點。'
  },
  {
    id: 2,
    code: '02',
    name: '港灣夕陽長椅',
    islandId: 0,
    x: 4.2,
    z: -7.0,
    radius: 1.65,
    desc: '靠近右側拱橋入口的觀景長椅區，可眺望淡藍海面與漂浮的航海浮標。'
  },
  {
    id: 3,
    code: '03',
    name: '西岸微拱木橋',
    islandId: 0,
    x: -7.0,
    z: -0.75,
    radius: 1.55,
    desc: '連接後方大主島與左前方半島的微拱形木棧橋，可同時俯瞰兩側港灣水面。'
  },
  {
    id: 4,
    code: '04',
    name: '櫻花半島花壇',
    islandId: 1,
    x: -11.0,
    z: 8.0,
    radius: 1.65,
    desc: '左前方半島中央的草皮與櫻花粉樹區域，連接左側拱橋與前方橫向木棧橋。'
  },
  {
    id: 5,
    code: '05',
    name: '薄荷拱橋觀景台',
    islandId: 1,
    x: 0.0,
    z: 8.0,
    radius: 1.55,
    desc: '橫跨左右雙半島的微拱形木棧橋中央，擁有薄荷青欄杆與開闊的海景視野。'
  },
  {
    id: 6,
    code: '06',
    name: '青翠東岸燈塔坪',
    islandId: 2,
    x: 11.2,
    z: 8.0,
    radius: 1.65,
    desc: '右前方半島的明亮廣場，伴隨青翠樹冠與懸臂路燈，完成全部 6 站集章！'
  }
];

// 遠端玩家造型配色表（依 roleId 區分）
const REMOTE_ROLE_STYLES = [
  { shirtColor: 0x1e88e5, hairColor: 0x3e2723, hasHat: true, hatColor: 0xffca28, hasBackpack: true },
  { shirtColor: 0xe53935, hairColor: 0x212121, hasHat: false, hatColor: 0xffffff, hasBackpack: true },
  { shirtColor: 0x43a047, hairColor: 0x5d4037, hasHat: true, hatColor: 0xff7043, hasBackpack: false },
  { shirtColor: 0x8e24aa, hairColor: 0x3e2723, hasHat: true, hatColor: 0x80deea, hasBackpack: true },
  { shirtColor: 0xfb8c00, hairColor: 0x4e342e, hasHat: false, hatColor: 0xffca28, hasBackpack: false }
];

// 宣告集章狀態管理物件
const stampState = {
  collectedIds: new Set(),
  activeSpot: null,
  circleMeshes: [],
  onUpdate: null
};

// 觸發集章狀態變更並透過 MP.progress 同步進度
function notifyStampStateChanged(justStampedSpot = null) {
  if (justStampedSpot) {
    stampState.activeSpot = justStampedSpot;
  }
  const count = stampState.collectedIds.size;
  const total = STAMP_SPOTS.length;

  if (typeof window.reportProgressToMP === 'function') {
    window.reportProgressToMP(count, count);
  }

  if (typeof stampState.onUpdate === 'function') {
    stampState.onUpdate({
      count: count,
      total: total,
      isCompleted: count >= total,
      activeSpot: stampState.activeSpot,
      collectedIds: Array.from(stampState.collectedIds)
    });
  }
}

// 重設所有集章圓圈為未完成橘色
function resetAllStampCircles() {
  stampState.collectedIds.clear();
  stampState.activeSpot = null;
  stampState.circleMeshes.forEach((circleObj) => {
    if (circleObj.fillMesh) {
      circleObj.fillMesh.material.color.setHex(0xff7043);
      circleObj.fillMesh.material.opacity = 0.55;
    }
    if (circleObj.edgeMesh) {
      circleObj.edgeMesh.material.color.setHex(0xff5722);
    }
  });
  if (typeof stampState.onUpdate === 'function') {
    stampState.onUpdate({
      count: 0,
      total: STAMP_SPOTS.length,
      isCompleted: false,
      activeSpot: null,
      collectedIds: []
    });
  }
}

// 計算某點在指定拱橋上的投影資訊
function projectOntoBridge(x, z, bridge) {
  const vx = bridge.x2 - bridge.x1;
  const vz = bridge.z2 - bridge.z1;
  const lenSq = vx * vx + vz * vz;
  let tRaw = 0;
  let t = 0;

  if (lenSq > 0.0001) {
    tRaw = ((x - bridge.x1) * vx + (z - bridge.z1) * vz) / lenSq;
    t = Math.max(0, Math.min(1, tRaw));
  }

  const spanX = bridge.x1 + t * vx;
  const spanZ = bridge.z1 + t * vz;
  const len = Math.sqrt(lenSq) || 1;
  const nx = -vz / len;
  const nz = vx / len;
  const latOffset = (x - spanX) * nx + (z - spanZ) * nz;
  const halfW = Math.max(0.2, bridge.width * 0.5 - 0.12);
  const clampedLat = Math.max(-halfW, Math.min(halfW, latOffset));
  const finalX = spanX + clampedLat * nx;
  const finalZ = spanZ + clampedLat * nz;
  const norm = (t - 0.5) * 2;
  const archY = (tRaw >= -0.05 && tRaw <= 1.05) ? Math.max(0, (1 - norm * norm) * 0.35) : 0;
  const distToClamped = Math.hypot(x - finalX, z - finalZ);
  const inside = (tRaw >= -0.08 && tRaw <= 1.08) && (Math.abs(latOffset) <= halfW + 0.08);

  return { inside, x: finalX, z: finalZ, y: archY, dist: distToClamped, t, tRaw };
}

// 判斷 (x, z) 是否在任一座陸地平台內
function isInsideAnyPlatform(x, z, pad = 0) {
  for (const p of WALKABLE_PLATFORMS) {
    if (x >= p.minX + pad && x <= p.maxX - pad && z >= p.minZ + pad && z <= p.maxZ - pad) {
      return p;
    }
  }
  return null;
}

// 判斷 (x, z) 是否在任一座拱橋橋面上
function getBridgeAt(x, z) {
  for (const b of WALKABLE_BRIDGES) {
    const proj = projectOntoBridge(x, z, b);
    if (proj.inside) {
      return { bridge: b, proj };
    }
  }
  return null;
}

// 取得某 (x, z) 座標對應的地面或拱橋橋面高度 Y
function getGroundHeightAt(x, z) {
  const plat = isInsideAnyPlatform(x, z);
  const bridgeHit = getBridgeAt(x, z);
  if (bridgeHit) {
    return plat ? Math.min(bridgeHit.proj.y, 0.35) : bridgeHit.proj.y;
  }
  return 0;
}

// 判斷某 (x, z) 座標目前所在的區域
function getZoneAt(x, z) {
  const plat = isInsideAnyPlatform(x, z);
  if (plat) {
    return { type: 'island', id: plat.id };
  }
  const bridgeHit = getBridgeAt(x, z);
  if (bridgeHit) {
    return { type: 'bridge', id: bridgeHit.bridge.id };
  }
  return { type: 'island', id: 0 };
}

// 檢查某 (x, z) 是否為合法可行走的陸地或橋面點
function isWalkableXZ(x, z) {
  if (isInsideAnyPlatform(x, z)) return true;
  if (getBridgeAt(x, z)) return true;
  return false;
}

// 將任意 (x, z) 座標限制或吸附到最近的可行走陸地或拱橋上
function clampToWalkableXZ(x, z) {
  const plat = isInsideAnyPlatform(x, z);
  const bridgeHit = getBridgeAt(x, z);

  if (plat && bridgeHit) {
    return { x, z, y: bridgeHit.proj.y };
  }
  if (plat) {
    return { x, z, y: 0 };
  }
  if (bridgeHit) {
    return { x: bridgeHit.proj.x, z: bridgeHit.proj.z, y: bridgeHit.proj.y };
  }

  let bestPt = { x: 0, z: -7.5, y: 0 };
  let bestDist = Infinity;

  for (const b of WALKABLE_BRIDGES) {
    const proj = projectOntoBridge(x, z, b);
    if (proj.dist < bestDist) {
      bestDist = proj.dist;
      bestPt = { x: proj.x, z: proj.z, y: proj.y };
    }
  }

  for (const p of WALKABLE_PLATFORMS) {
    const cx = Math.max(p.minX, Math.min(p.maxX, x));
    const cz = Math.max(p.minZ, Math.min(p.maxZ, z));
    const d = Math.hypot(x - cx, z - cz);
    if (d < bestDist) {
      bestDist = d;
      bestPt = { x: cx, z: cz, y: 0 };
    }
  }

  return bestPt;
}

// 取得連接兩座島嶼的拱橋物件
function findBridgeBetween(islandA, islandB) {
  for (const b of WALKABLE_BRIDGES) {
    if ((b.fromIsland === islandA && b.toIsland === islandB) ||
        (b.fromIsland === islandB && b.toIsland === islandA)) {
      return b;
    }
  }
  return null;
}

// 規劃從起點到終點的可行走路徑點序列
function buildWalkPath(startPos, endPt) {
  const startZone = getZoneAt(startPos.x, startPos.z);
  const endZone = getZoneAt(endPt.x, endPt.z);

  if (startZone.type === endZone.type && startZone.id === endZone.id) {
    return [new THREE.Vector3(endPt.x, endPt.y, endPt.z)];
  }

  if (startZone.type === 'bridge' && endZone.type === 'island') {
    const curBridge = WALKABLE_BRIDGES[startZone.id];
    if (curBridge.fromIsland === endZone.id) {
      return [
        new THREE.Vector3(curBridge.x1, 0, curBridge.z1),
        new THREE.Vector3(endPt.x, 0, endPt.z)
      ];
    }
    if (curBridge.toIsland === endZone.id) {
      return [
        new THREE.Vector3(curBridge.x2, 0, curBridge.z2),
        new THREE.Vector3(endPt.x, 0, endPt.z)
      ];
    }
  }

  if (startZone.type === 'island' && endZone.type === 'bridge') {
    const targetBridge = WALKABLE_BRIDGES[endZone.id];
    if (targetBridge.fromIsland === startZone.id) {
      return [
        new THREE.Vector3(targetBridge.x1, 0, targetBridge.z1),
        new THREE.Vector3(endPt.x, endPt.y, endPt.z)
      ];
    }
    if (targetBridge.toIsland === startZone.id) {
      return [
        new THREE.Vector3(targetBridge.x2, 0, targetBridge.z2),
        new THREE.Vector3(endPt.x, endPt.y, endPt.z)
      ];
    }
  }

  const bridge = findBridgeBetween(startZone.id, endZone.id);
  if (bridge) {
    const forward = (bridge.fromIsland === startZone.id);
    const entryX = forward ? bridge.x1 : bridge.x2;
    const entryZ = forward ? bridge.z1 : bridge.z2;
    const exitX = forward ? bridge.x2 : bridge.x1;
    const exitZ = forward ? bridge.z2 : bridge.z1;
    const midX = (bridge.x1 + bridge.x2) * 0.5;
    const midZ = (bridge.z1 + bridge.z2) * 0.5;
    return [
      new THREE.Vector3(entryX, 0, entryZ),
      new THREE.Vector3(midX, 0.35, midZ),
      new THREE.Vector3(exitX, 0, exitZ),
      new THREE.Vector3(endPt.x, endPt.y, endPt.z)
    ];
  }

  return [new THREE.Vector3(endPt.x, endPt.y, endPt.z)];
}

// 取得鍵盤輸入方向向量（WASD 與方向鍵）
function getKeyboardMoveDirection() {
  const keys = window.activeKeys;
  if (!keys) return null;

  let forwardInput = 0;
  let rightInput = 0;

  if (keys['KeyW'] || keys['ArrowUp']) forwardInput += 1;
  if (keys['KeyS'] || keys['ArrowDown']) forwardInput -= 1;
  if (keys['KeyD'] || keys['ArrowRight']) rightInput += 1;
  if (keys['KeyA'] || keys['ArrowLeft']) rightInput -= 1;

  if (forwardInput === 0 && rightInput === 0) return null;

  let fwdX = 0;
  let fwdZ = -1;
  let rightX = 1;
  let rightZ = 0;

  if (currentCameraRef) {
    const camFwd = new THREE.Vector3();
    currentCameraRef.getWorldDirection(camFwd);
    camFwd.y = 0;
    if (camFwd.lengthSq() > 0.0001) {
      camFwd.normalize();
      fwdX = camFwd.x;
      fwdZ = camFwd.z;
      rightX = -camFwd.z;
      rightZ = camFwd.x;
    }
  }

  let moveX = fwdX * forwardInput + rightX * rightInput;
  let moveZ = fwdZ * forwardInput + rightZ * rightInput;
  const len = Math.hypot(moveX, moveZ);
  if (len < 0.0001) return null;

  return { x: moveX / len, z: moveZ / len };
}

// 建立 6 個集章點的地圓圈
function createStampCircles(scene) {
  stampState.circleMeshes = [];
  stampState.collectedIds.clear();
  stampState.activeSpot = null;

  STAMP_SPOTS.forEach(spot => {
    const groundY = getGroundHeightAt(spot.x, spot.z);
    const geo = new THREE.CircleGeometry(spot.radius, 32);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff7043,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(spot.x, groundY + 0.03, spot.z);
    scene.add(mesh);

    const edgeGeo = new THREE.RingGeometry(spot.radius * 0.9, spot.radius, 32);
    edgeGeo.rotateX(-Math.PI / 2);
    const edgeMat = new THREE.MeshBasicMaterial({
      color: 0xff5722,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const edgeMesh = new THREE.Mesh(edgeGeo, edgeMat);
    edgeMesh.position.set(spot.x, groundY + 0.035, spot.z);
    scene.add(edgeMesh);

    stampState.circleMeshes.push({
      spotId: spot.id,
      fillMesh: mesh,
      edgeMesh: edgeMesh
    });
  });

  notifyStampStateChanged(null);
}

// 檢查玩家是否走進任一集章點圓圈
function checkPlayerStampCollision(playerX, playerZ) {
  STAMP_SPOTS.forEach((spot, idx) => {
    const dist = Math.hypot(playerX - spot.x, playerZ - spot.z);
    if (dist <= spot.radius) {
      if (!stampState.collectedIds.has(spot.id)) {
        stampState.collectedIds.add(spot.id);
        const circleObj = stampState.circleMeshes[idx];
        if (circleObj) {
          circleObj.fillMesh.material.color.setHex(0x2ecc71);
          circleObj.fillMesh.material.opacity = 0.65;
          circleObj.edgeMesh.material.color.setHex(0x1e8449);
        }
        notifyStampStateChanged(spot);
      } else if (!stampState.activeSpot || stampState.activeSpot.id !== spot.id) {
        stampState.activeSpot = spot;
        notifyStampStateChanged(spot);
      }
    }
  });
}

// 將 3D 世界座標投影為 2D 螢幕像素座標
function projectWorldToScreen(x, y, z, canvasWidth, canvasHeight) {
  if (!currentCameraRef) return null;
  const vec = new THREE.Vector3(x, y, z);
  vec.project(currentCameraRef);
  if (vec.z > 1) return null;
  const sx = (vec.x * 0.5 + 0.5) * canvasWidth;
  const sy = (-vec.y * 0.5 + 0.5) * canvasHeight;
  return { x: sx, y: sy, z: vec.z };
}

// 建立紅白相間海港磚紋貼圖
function createHarborStripeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f4f1ea';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#d9534f';
  ctx.fillRect(0, 0, 32, 128);
  ctx.fillRect(64, 0, 32, 128);
  ctx.fillStyle = '#34495e';
  ctx.fillRect(0, 100, 128, 28);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

// 建立玩家頭頂暱稱 Sprite 標籤
function createNicknameSprite(nickname, isRemote = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = isRemote ? 'rgba(15, 118, 110, 0.85)' : 'rgba(20, 35, 50, 0.82)';
  ctx.fillRect(16, 10, canvas.width - 32, canvas.height - 20);
  ctx.font = 'bold 26px "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  const labelText = (nickname && nickname.trim()) ? nickname.trim() : '玩家';
  ctx.fillText(labelText, canvas.width / 2, canvas.height / 2 + 1);
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.2, 0.55, 1);
  return sprite;
}

// 建立低多邊形樹木函式
function createLowPolyTree(scene, x, z, colorType = 'green') {
  const treeGroup = new THREE.Group();
  treeGroup.position.set(x, 0, z);
  const trunkGeo = new THREE.CylinderGeometry(0.2, 0.35, 2.5, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x795548, flatShading: true });
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 1.25;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  treeGroup.add(trunk);

  let leafHex = 0x43a047;
  if (colorType === 'pink') leafHex = 0xf48fb1;
  if (colorType === 'orange') leafHex = 0xff9800;
  const leafMat = new THREE.MeshStandardMaterial({ color: leafHex, flatShading: true, roughness: 0.75 });

  const crownSpecs = [
    { radius: 1.25, pos: [0.15, 2.9, 0.1] },
    { radius: 0.95, pos: [-0.75, 2.6, -0.2] },
    { radius: 0.8, pos: [0.2, 3.7, -0.35] }
  ];
  crownSpecs.forEach(spec => {
    const crownGeo = new THREE.DodecahedronGeometry(spec.radius, 0);
    const crown = new THREE.Mesh(crownGeo, leafMat);
    crown.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    crown.rotation.set(Math.random() * 2, Math.random() * 2, 0);
    crown.castShadow = true;
    crown.receiveShadow = true;
    treeGroup.add(crown);
  });
  scene.add(treeGroup);
}

// 建立現代長椅函式
function createModernBench(scene, x, z, rotationY = 0) {
  const benchGroup = new THREE.Group();
  benchGroup.position.set(x, 0, z);
  benchGroup.rotation.y = rotationY;
  const woodMat = new THREE.MeshStandardMaterial({ color: 0xd49a6a, flatShading: true });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true });

  [-0.2, 0.2].forEach(offsetZ => {
    const plankGeo = new THREE.BoxGeometry(2.6, 0.1, 0.32);
    const plank = new THREE.Mesh(plankGeo, woodMat);
    plank.position.set(0, 0.6, offsetZ);
    plank.castShadow = true;
    plank.receiveShadow = true;
    benchGroup.add(plank);
  });

  const backGeo = new THREE.BoxGeometry(2.6, 0.45, 0.1);
  const back = new THREE.Mesh(backGeo, woodMat);
  back.position.set(0, 1.0, -0.36);
  back.rotation.x = -0.15;
  back.castShadow = true;
  back.receiveShadow = true;
  benchGroup.add(back);

  [-1.1, 1.1].forEach(offsetX => {
    const legGeo = new THREE.BoxGeometry(0.14, 0.85, 0.78);
    const leg = new THREE.Mesh(legGeo, frameMat);
    leg.position.set(offsetX, 0.425, 0);
    leg.castShadow = true;
    benchGroup.add(leg);
  });
  scene.add(benchGroup);
}

// 建立 L 型懸臂式青白光路燈函式
function createCantileverLamp(scene, x, z, rotationY = 0) {
  const lampGroup = new THREE.Group();
  lampGroup.position.set(x, 0, z);
  lampGroup.rotation.y = rotationY;
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x37474f, flatShading: true });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xe0f7fa,
    emissive: 0x80deea,
    emissiveIntensity: 0.95,
    flatShading: true
  });

  const baseGeo = new THREE.BoxGeometry(0.6, 0.45, 0.6);
  const base = new THREE.Mesh(baseGeo, poleMat);
  base.position.y = 0.225;
  base.castShadow = true;
  lampGroup.add(base);

  const poleGeo = new THREE.CylinderGeometry(0.08, 0.1, 4.6, 8);
  const pole = new THREE.Mesh(poleGeo, poleMat);
  pole.position.y = 2.5;
  pole.castShadow = true;
  lampGroup.add(pole);

  const armGeo = new THREE.BoxGeometry(0.1, 0.1, 1.3);
  const arm = new THREE.Mesh(armGeo, poleMat);
  arm.position.set(0, 4.75, 0.55);
  arm.castShadow = true;
  lampGroup.add(arm);

  const bulbGeo = new THREE.SphereGeometry(0.32, 8, 6);
  const bulb = new THREE.Mesh(bulbGeo, bulbMat);
  bulb.position.set(0, 4.45, 1.1);
  lampGroup.add(bulb);

  const pointLight = new THREE.PointLight(0xb2ebf2, 0.65, 11);
  pointLight.position.set(0, 4.3, 1.1);
  lampGroup.add(pointLight);
  scene.add(lampGroup);
}

// 建立 10 段有接縫微拱形木棧橋與薄荷青綠色雙層橫桿欄杆函式
function createArchedBridge(scene, x1, z1, x2, z2, width = 3.4) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const length = Math.hypot(dx, dz);
  const angle = Math.atan2(dx, dz);
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
  bridgeGroup.rotation.y = angle;

  const woodDeckMat = new THREE.MeshStandardMaterial({ color: 0x6d4c41, flatShading: true });
  const tealRailMat = new THREE.MeshStandardMaterial({ color: 0x26a69a, flatShading: true });
  const whiteCapMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true });

  const segments = 10;
  const segLen = length / segments;
  for (let i = 0; i < segments; i++) {
    const localZ = -length / 2 + segLen * (i + 0.5);
    const norm = localZ / (length / 2);
    const archY = (1 - norm * norm) * 0.35;
    const plankGeo = new THREE.BoxGeometry(width, 0.28, segLen * 0.92);
    const plank = new THREE.Mesh(plankGeo, woodDeckMat);
    plank.position.set(0, archY - 0.14, localZ);
    plank.castShadow = true;
    plank.receiveShadow = true;
    bridgeGroup.add(plank);
  }

  [-width / 2 + 0.18, width / 2 - 0.18].forEach(offsetX => {
    [1.05, 0.6].forEach(railHeight => {
      const railGeo = new THREE.BoxGeometry(0.12, 0.1, length);
      const rail = new THREE.Mesh(railGeo, tealRailMat);
      rail.position.set(offsetX, railHeight + 0.2, 0);
      rail.castShadow = true;
      bridgeGroup.add(rail);
    });

    const postCount = Math.max(3, Math.floor(length / 1.8) + 1);
    const postGeo = new THREE.BoxGeometry(0.16, 1.15, 0.16);
    const capGeo = new THREE.BoxGeometry(0.22, 0.1, 0.22);
    for (let i = 0; i < postCount; i++) {
      const posZ = -length / 2 + (length / (postCount - 1)) * i;
      const norm = posZ / (length / 2);
      const archY = (1 - norm * norm) * 0.35;
      const post = new THREE.Mesh(postGeo, tealRailMat);
      post.position.set(offsetX, archY + 0.55, posZ);
      post.castShadow = true;
      bridgeGroup.add(post);

      const cap = new THREE.Mesh(capGeo, whiteCapMat);
      cap.position.set(offsetX, archY + 1.15, posZ);
      bridgeGroup.add(cap);
    }
  });
  scene.add(bridgeGroup);
}

// 建立水面八面體航海浮標函式
function createWaterBuoy(scene, x, z, colorHex = 0xff7043) {
  const buoyGroup = new THREE.Group();
  buoyGroup.position.set(x, -1.1, z);
  const baseGeo = new THREE.CylinderGeometry(0.65, 0.75, 0.35, 8);
  const baseMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true });
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.castShadow = true;
  base.receiveShadow = true;
  buoyGroup.add(base);

  const topGeo = new THREE.OctahedronGeometry(0.45, 0);
  const topMat = new THREE.MeshStandardMaterial({ color: colorHex, flatShading: true });
  const top = new THREE.Mesh(topGeo, topMat);
  top.position.y = 0.55;
  top.castShadow = true;
  buoyGroup.add(top);

  scene.add(buoyGroup);
  floatingProps.push({
    mesh: buoyGroup,
    baseY: -1.1,
    phase: Math.random() * Math.PI * 2
  });
}

// 輔助函式：建立膠囊幾何體
function createCapsuleGeometry(radius, cylinderLength, radialSegments = 10) {
  const group = new THREE.Group();
  const cylGeo = new THREE.CylinderGeometry(radius, radius, cylinderLength, radialSegments);
  const cylMesh = new THREE.Mesh(cylGeo);
  group.add(cylMesh);

  const topCapGeo = new THREE.SphereGeometry(radius, radialSegments, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  const topCap = new THREE.Mesh(topCapGeo);
  topCap.position.y = cylinderLength / 2;
  group.add(topCap);

  const botCapGeo = new THREE.SphereGeometry(radius, radialSegments, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const botCap = new THREE.Mesh(botCapGeo);
  botCap.position.y = -cylinderLength / 2;
  group.add(botCap);

  return { group, totalHeight: cylinderLength + radius * 2 };
}

// 輔助函式：將膠囊部件加入指定材質並啟用陰影
function createCapsuleMesh(radius, cylinderLength, material, radialSegments = 10) {
  const { group, totalHeight } = createCapsuleGeometry(radius, cylinderLength, radialSegments);
  group.traverse(child => {
    if (child.isMesh) {
      child.material = material;
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return { mesh: group, totalHeight };
}

// 建立角色模組
function createCharacterMover(scene, waypoints, options = {}) {
  const nickname = options.nickname ?? '';
  const isPlayer = options.isPlayer ?? false;
  const isRemote = options.isRemote ?? false;
  const shirtColor = options.shirtColor ?? 0xe53935;
  const hairColor = options.hairColor ?? 0x3e2723;
  const hasHat = options.hasHat ?? false;
  const hatColor = options.hatColor ?? 0xffca28;
  const hasBackpack = options.hasBackpack ?? false;
  const backpackColor = options.backpackColor ?? 0x455a64;
  const hasPet = options.hasPet ?? false;
  const petColor = options.petColor ?? 0xff8a65;
  const isCyclist = options.isCyclist ?? false;
  const speed = options.speed ?? (isPlayer ? 4.2 : 2.0);

  const headRadius = 0.24;
  const bodyTotalHeight = headRadius * 2 * 1.5;
  const bodyRadius = 0.18;
  const bodyCylLen = Math.max(0.1, bodyTotalHeight - bodyRadius * 2);

  const rootGroup = new THREE.Group();
  rootGroup.position.copy(waypoints[0]);

  const avatarGroup = new THREE.Group();
  avatarGroup.position.y = isCyclist ? 0.34 : 0;
  rootGroup.add(avatarGroup);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xffccaa, flatShading: true });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, flatShading: true });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, flatShading: true });
  const limbMat = new THREE.MeshStandardMaterial({ color: 0x37474f, flatShading: true });

  const legRadius = 0.075;
  const legCylLen = 0.22;
  const legTotalHeight = legCylLen + legRadius * 2;
  const hipPivotY = legTotalHeight;

  const leftLegJoint = new THREE.Group();
  leftLegJoint.position.set(-0.11, hipPivotY, 0);
  const leftLegObj = createCapsuleMesh(legRadius, legCylLen, limbMat, 8);
  leftLegObj.mesh.position.y = -legTotalHeight / 2;
  leftLegJoint.add(leftLegObj.mesh);
  avatarGroup.add(leftLegJoint);

  const rightLegJoint = new THREE.Group();
  rightLegJoint.position.set(0.11, hipPivotY, 0);
  const rightLegObj = createCapsuleMesh(legRadius, legCylLen, limbMat, 8);
  rightLegObj.mesh.position.y = -legTotalHeight / 2;
  rightLegJoint.add(rightLegObj.mesh);
  avatarGroup.add(rightLegJoint);

  const torsoObj = createCapsuleMesh(bodyRadius, bodyCylLen, shirtMat, 10);
  torsoObj.mesh.position.y = hipPivotY + bodyTotalHeight / 2;
  avatarGroup.add(torsoObj.mesh);

  const shoulderPivotY = hipPivotY + bodyTotalHeight - 0.14;
  const armRadius = 0.065;
  const armCylLen = 0.2;
  const armTotalHeight = armCylLen + armRadius * 2;

  const leftArmJoint = new THREE.Group();
  leftArmJoint.position.set(-(bodyRadius + armRadius * 0.8), shoulderPivotY, 0);
  const leftArmObj = createCapsuleMesh(armRadius, armCylLen, skinMat, 8);
  leftArmObj.mesh.position.y = -armTotalHeight / 2 + 0.05;
  leftArmJoint.add(leftArmObj.mesh);
  avatarGroup.add(leftArmJoint);

  const rightArmJoint = new THREE.Group();
  rightArmJoint.position.set(bodyRadius + armRadius * 0.8, shoulderPivotY, 0);
  const rightArmObj = createCapsuleMesh(armRadius, armCylLen, skinMat, 8);
  rightArmObj.mesh.position.y = -armTotalHeight / 2 + 0.05;
  rightArmJoint.add(rightArmObj.mesh);
  avatarGroup.add(rightArmJoint);

  const headGroup = new THREE.Group();
  headGroup.position.y = hipPivotY + bodyTotalHeight + headRadius * 0.92;
  const headGeo = new THREE.SphereGeometry(headRadius, 12, 10);
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  const hairGeo = new THREE.SphereGeometry(headRadius * 1.04, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.65);
  const hairMesh = new THREE.Mesh(hairGeo, hairMat);
  hairMesh.rotation.x = -0.25;
  hairMesh.castShadow = true;
  headGroup.add(hairMesh);

  if (hasHat) {
    const hatMat = new THREE.MeshStandardMaterial({ color: hatColor, flatShading: true });
    const crownGeo = new THREE.CylinderGeometry(headRadius * 0.72, headRadius * 0.82, 0.16, 10);
    const crownMesh = new THREE.Mesh(crownGeo, hatMat);
    crownMesh.position.y = headRadius * 0.95;
    crownMesh.castShadow = true;
    headGroup.add(crownMesh);

    const brimGeo = new THREE.BoxGeometry(headRadius * 1.7, 0.04, headRadius * 1.9);
    const brimMesh = new THREE.Mesh(brimGeo, hatMat);
    brimMesh.position.set(0, headRadius * 0.88, headRadius * 0.25);
    brimMesh.castShadow = true;
    headGroup.add(brimMesh);
  }

  avatarGroup.add(headGroup);

  if (hasBackpack) {
    const packMat = new THREE.MeshStandardMaterial({ color: backpackColor, flatShading: true });
    const packGeo = new THREE.BoxGeometry(0.32, 0.42, 0.18);
    const packMesh = new THREE.Mesh(packGeo, packMat);
    packMesh.position.set(0, hipPivotY + bodyTotalHeight * 0.55, -(bodyRadius + 0.08));
    packMesh.castShadow = true;
    packMesh.receiveShadow = true;
    avatarGroup.add(packMesh);
  }

  if (isPlayer || isRemote || nickname) {
    const nameSprite = createNicknameSprite(nickname || '玩家', isRemote);
    nameSprite.position.set(0, hipPivotY + bodyTotalHeight + headRadius * 2.35, 0);
    avatarGroup.add(nameSprite);
  }

  let frontWheel = null;
  let backWheel = null;

  if (isCyclist) {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xff5722, flatShading: true });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, flatShading: true });
    const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.12, 12);
    wheelGeo.rotateZ(Math.PI / 2);

    frontWheel = new THREE.Mesh(wheelGeo, tireMat);
    frontWheel.position.set(0, 0.36, 0.65);
    frontWheel.castShadow = true;
    rootGroup.add(frontWheel);

    backWheel = new THREE.Mesh(wheelGeo, tireMat);
    backWheel.position.set(0, 0.36, -0.65);
    backWheel.castShadow = true;
    rootGroup.add(backWheel);

    const frameGeo = new THREE.BoxGeometry(0.1, 0.12, 1.3);
    const frame = new THREE.Mesh(frameGeo, frameMat);
    frame.position.set(0, 0.55, 0);
    frame.castShadow = true;
    rootGroup.add(frame);
  }

  scene.add(rootGroup);

  let petData = null;
  if (hasPet) {
    const petGroup = new THREE.Group();
    petGroup.position.set(waypoints[0].x + 0.6, waypoints[0].y, waypoints[0].z - 0.6);
    const petMat = new THREE.MeshStandardMaterial({ color: petColor, flatShading: true });

    const petBody = createCapsuleMesh(0.11, 0.24, petMat, 8);
    petBody.mesh.rotation.x = Math.PI / 2;
    petBody.mesh.position.y = 0.18;
    petGroup.add(petBody.mesh);

    const petHeadGeo = new THREE.SphereGeometry(0.13, 10, 8);
    const petHead = new THREE.Mesh(petHeadGeo, petMat);
    petHead.position.set(0, 0.3, 0.18);
    petHead.castShadow = true;
    petGroup.add(petHead);

    const tailGeo = new THREE.CylinderGeometry(0.03, 0.05, 0.2, 6);
    const tail = new THREE.Mesh(tailGeo, petMat);
    tail.position.set(0, 0.32, -0.2);
    tail.rotation.x = 0.6;
    petGroup.add(tail);

    scene.add(petGroup);
    petData = { mesh: petGroup, tail: tail, phase: 0 };
  }

  const moverEntry = {
    mesh: rootGroup,
    isPlayer: isPlayer,
    isRemote: isRemote,
    waypoints: waypoints,
    targetIndex: 1,
    direction: 1,
    clickQueue: [],
    clickTarget: null,
    remoteTargetPos: waypoints[0].clone(),
    remoteTargetFacing: 0,
    isMoving: !isPlayer && !isRemote,
    speed: speed,
    isCyclist: isCyclist,
    leftLegJoint: leftLegJoint,
    rightLegJoint: rightLegJoint,
    leftArmJoint: leftArmJoint,
    rightArmJoint: rightArmJoint,
    frontWheel: frontWheel,
    backWheel: backWheel,
    pet: petData,
    phase: Math.random() * Math.PI * 2
  };

  if (!isRemote) {
    movers.push(moverEntry);
  }
  return moverEntry;
}

// 同步 MP.on('players') 傳來的玩家清單（排除自己）
function syncRemotePlayersFromMP(playersData, myId) {
  if (!currentSceneRef) return;

  const list = Array.isArray(playersData)
    ? playersData
    : (playersData && typeof playersData === 'object' ? Object.values(playersData) : []);

  const activeIds = new Set();

  list.forEach((pData, idx) => {
    if (!pData || typeof pData !== 'object') return;
    const pid = pData.id ?? pData.playerId ?? pData.socketId ?? `p_${idx}`;
    if (myId && String(pid) === String(myId)) return;

    const px = Number(pData.x);
    const pz = Number(pData.z);
    if (!Number.isFinite(px) || !Number.isFinite(pz)) return;

    activeIds.add(String(pid));
    const groundY = getGroundHeightAt(px, pz);
    const nick = pData.nickname ?? pData.name ?? '玩家';
    const roleId = Number(pData.roleId ?? pData.avatarId ?? 0) || 0;
    const facing = Number(pData.facing ?? pData.angle ?? 0) || 0;

    let entry = remotePlayers.get(String(pid));
    if (!entry || entry.nickname !== nick || entry.roleId !== roleId) {
      if (entry && entry.mover && entry.mover.mesh) {
        currentSceneRef.remove(entry.mover.mesh);
      }
      const style = REMOTE_ROLE_STYLES[Math.abs(roleId) % REMOTE_ROLE_STYLES.length];
      const mover = createCharacterMover(
        currentSceneRef,
        [new THREE.Vector3(px, groundY, pz)],
        {
          nickname: nick,
          isRemote: true,
          shirtColor: style.shirtColor,
          hairColor: style.hairColor,
          hasHat: style.hasHat,
          hatColor: style.hatColor,
          hasBackpack: style.hasBackpack,
          hasPet: false,
          speed: 4.2
        }
      );
      mover.mesh.rotation.y = facing;
      entry = {
        id: String(pid),
        nickname: nick,
        roleId: roleId,
        mover: mover
      };
      remotePlayers.set(String(pid), entry);
    }

    entry.mover.remoteTargetPos.set(px, groundY, pz);
    entry.mover.remoteTargetFacing = facing;
  });

  remotePlayers.forEach((entry, id) => {
    if (!activeIds.has(id)) {
      if (entry.mover && entry.mover.mesh) {
        currentSceneRef.remove(entry.mover.mesh);
      }
      remotePlayers.delete(id);
    }
  });
}

// 取得本地玩家目前位置與面向
function getLocalPlayerTransform() {
  if (!playerMover || !playerMover.mesh) {
    return { x: 0, z: -7.5, facing: 0 };
  }
  return {
    x: Number(playerMover.mesh.position.x.toFixed(3)),
    z: Number(playerMover.mesh.position.z.toFixed(3)),
    facing: Number(playerMover.mesh.rotation.y.toFixed(3))
  };
}

// 設定玩家點擊目標地點並顯示光圈標記
function setPlayerMoveTarget(worldPoint) {
  if (!playerMover || !worldPoint) return;
  const safePt = clampToWalkableXZ(worldPoint.x, worldPoint.z);
  const pathList = buildWalkPath(playerMover.mesh.position, safePt);
  playerMover.clickQueue = pathList;
  playerMover.clickTarget = playerMover.clickQueue.shift() || null;
  playerMover.isMoving = Boolean(playerMover.clickTarget);

  if (targetMarker) {
    targetMarker.position.set(safePt.x, safePt.y + 0.05, safePt.z);
    targetMarker.visible = true;
  }
}

// 點擊集章點時讓玩家角色走過去
function movePlayerToStampSpot(spotId) {
  const spot = STAMP_SPOTS.find(item => item.id === spotId);
  if (!spot) return;
  const y = getGroundHeightAt(spot.x, spot.z);
  setPlayerMoveTarget({ x: spot.x, y: y, z: spot.z });
}

// 即時更新或重建玩家角色外觀與暱稱
function applyPlayerCustomization(config) {
  if (!currentSceneRef) return;
  let pos = new THREE.Vector3(0, 0, -7.5);
  let rotY = 0;

  if (playerMover && playerMover.mesh) {
    pos = playerMover.mesh.position.clone();
    rotY = playerMover.mesh.rotation.y;
    if (playerMover.pet && playerMover.pet.mesh) {
      currentSceneRef.remove(playerMover.pet.mesh);
    }
    currentSceneRef.remove(playerMover.mesh);
    movers = movers.filter(item => item !== playerMover);
  }

  playerMover = createCharacterMover(currentSceneRef, [pos], {
    nickname: config.nickname,
    isPlayer: true,
    shirtColor: config.shirtColor,
    hairColor: config.hairColor,
    hasHat: config.hasHat,
    hatColor: config.hatColor,
    hasBackpack: config.hasBackpack,
    backpackColor: 0x283593,
    hasPet: config.hasPet,
    petColor: config.petColor,
    isCyclist: false,
    speed: 4.2
  });
  playerMover.mesh.rotation.y = rotY;
}

// 建立完整 3D 場景
function buildScene(scene, camera = null) {
  currentSceneRef = scene;
  if (camera) currentCameraRef = camera;
  movers = [];
  floatingProps = [];
  remotePlayers.clear();
  playerMover = null;

  const ringGeo = new THREE.RingGeometry(0.35, 0.6, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff, side: THREE.DoubleSide });
  targetMarker = new THREE.Mesh(ringGeo, ringMat);
  targetMarker.visible = false;
  scene.add(targetMarker);

  const waterGeo = new THREE.PlaneGeometry(260, 260);
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x7fd4ff, roughness: 0.2, metalness: 0.15 });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = -1.25;
  water.receiveShadow = true;
  scene.add(water);

  const harborTex = createHarborStripeTexture();
  harborTex.repeat.set(5, 1);
  const topMat = new THREE.MeshStandardMaterial({ color: 0xf7f3e8, flatShading: true });
  const sideMat = new THREE.MeshStandardMaterial({ map: harborTex, flatShading: true });
  const platformMaterials = [sideMat, sideMat, topMat, topMat, sideMat, sideMat];

  const platforms = [
    { w: 16, d: 13, x: 0, z: -10 },
    { w: 12, d: 12, x: -11, z: 8 },
    { w: 12, d: 12, x: 11, z: 8 }
  ];
  const turfMat = new THREE.MeshStandardMaterial({ color: 0x8bc34a, flatShading: true });

  platforms.forEach((p, idx) => {
    const platGeo = new THREE.BoxGeometry(p.w, 1.5, p.d);
    const platMesh = new THREE.Mesh(platGeo, platformMaterials);
    platMesh.position.set(p.x, -0.75, p.z);
    platMesh.castShadow = true;
    platMesh.receiveShadow = true;
    scene.add(platMesh);

    const turfGeo = new THREE.BoxGeometry(p.w * 0.35, 0.16, p.d * 0.35);
    const turf = new THREE.Mesh(turfGeo, turfMat);
    const offsetX = idx === 0 ? -p.w * 0.25 : (idx === 1 ? -p.w * 0.22 : p.w * 0.22);
    const offsetZ = idx === 0 ? -p.d * 0.22 : p.d * 0.22;
    turf.position.set(p.x + offsetX, 0.08, p.z + offsetZ);
    turf.castShadow = true;
    turf.receiveShadow = true;
    scene.add(turf);
  });

  createArchedBridge(scene, -5, -3.5, -9, 2, 3.4);
  createArchedBridge(scene, 5, -3.5, 9, 2, 3.4);
  createArchedBridge(scene, -5, 8, 5, 8, 3.2);
  createStampCircles(scene);

  createLowPolyTree(scene, -5.5, -13.5, 'green');
  createLowPolyTree(scene, -2.5, -14.2, 'pink');
  createLowPolyTree(scene, 5.8, -13.5, 'orange');
  createLowPolyTree(scene, 6.2, -8.5, 'green');
  createLowPolyTree(scene, -14.5, 11.5, 'pink');
  createLowPolyTree(scene, -14.8, 5.5, 'green');
  createLowPolyTree(scene, -8.5, 12.2, 'orange');
  createLowPolyTree(scene, 14.5, 11.5, 'green');
  createLowPolyTree(scene, 14.5, 5.5, 'pink');
  createLowPolyTree(scene, 8.5, 12.2, 'green');

  createModernBench(scene, 0, -14.2, 0);
  createModernBench(scene, 2.5, -8.5, Math.PI);
  createModernBench(scene, -14.5, 8.5, Math.PI / 2);
  createModernBench(scene, 14.5, 8.5, -Math.PI / 2);

  createCantileverLamp(scene, -6.5, -5.5, Math.PI * 0.25);
  createCantileverLamp(scene, 6.5, -5.5, -Math.PI * 0.25);
  createCantileverLamp(scene, -7.2, 4.2, Math.PI * 0.75);
  createCantileverLamp(scene, 7.2, 4.2, -Math.PI * 0.75);

  createWaterBuoy(scene, 0, 1.5, 0xff7043);
  createWaterBuoy(scene, -14, -3, 0xffca28);
  createWaterBuoy(scene, 14, -3, 0x26a69a);

  playerMover = createCharacterMover(
    scene,
    [new THREE.Vector3(0, 0, -7.5)],
    { nickname: '玩家', isPlayer: true, shirtColor: 0x1e88e5, hairColor: 0x3e2723, hasHat: true, hatColor: 0xffca28, hasBackpack: true, backpackColor: 0x283593, hasPet: true, petColor: 0xff8a65, isCyclist: false, speed: 4.2 }
  );

  createCharacterMover(
    scene,
    [new THREE.Vector3(-11, 0, 8), new THREE.Vector3(-5, 0, 8), new THREE.Vector3(0, 0.35, 8), new THREE.Vector3(5, 0, 8), new THREE.Vector3(11, 0, 8)],
    { shirtColor: 0xe91e63, hairColor: 0x4e342e, hasHat: true, hatColor: 0xffca28, hasBackpack: true, backpackColor: 0x37474f, hasPet: false, isCyclist: true, speed: 4.5 }
  );

  createCharacterMover(
    scene,
    [new THREE.Vector3(2, 0, -10), new THREE.Vector3(5, 0, -3.5), new THREE.Vector3(7, 0.35, -0.75), new THREE.Vector3(9, 0, 2), new THREE.Vector3(10, 0, 6)],
    { shirtColor: 0x00bcd4, hairColor: 0x212121, hasHat: false, hasBackpack: true, backpackColor: 0x1565c0, hasPet: true, petColor: 0xffb74d, isCyclist: true, speed: 4.0 }
  );

  createCharacterMover(
    scene,
    [new THREE.Vector3(-2, 0, -10), new THREE.Vector3(-5, 0, -3.5), new THREE.Vector3(-7, 0.35, -0.75), new THREE.Vector3(-9, 0, 2), new THREE.Vector3(-11, 0, 6)],
    { shirtColor: 0x8bc34a, hairColor: 0x8d6e63, hasHat: true, hatColor: 0xff7043, hasBackpack: false, hasPet: true, petColor: 0xa1887f, isCyclist: false, speed: 1.9 }
  );
}

// 每幀更新場景中所有動態物件
function updateScene(deltaTime) {
  movers.forEach(mover => {
    let movingNow = false;

    if (mover.isPlayer) {
      const keyDir = getKeyboardMoveDirection();

      if (keyDir) {
        mover.clickTarget = null;
        mover.clickQueue = [];
        mover.isMoving = true;
        if (targetMarker) targetMarker.visible = false;

        const step = mover.speed * deltaTime;
        const rawNextX = mover.mesh.position.x + keyDir.x * step;
        const rawNextZ = mover.mesh.position.z + keyDir.z * step;

        if (isWalkableXZ(rawNextX, rawNextZ)) {
          const nextY = getGroundHeightAt(rawNextX, rawNextZ);
          mover.mesh.position.set(rawNextX, nextY, rawNextZ);
        } else {
          const slideX = isWalkableXZ(rawNextX, mover.mesh.position.z) ? rawNextX : mover.mesh.position.x;
          const slideZ = isWalkableXZ(mover.mesh.position.x, rawNextZ) ? rawNextZ : mover.mesh.position.z;
          const slideY = getGroundHeightAt(slideX, slideZ);
          mover.mesh.position.set(slideX, slideY, slideZ);
        }

        mover.mesh.lookAt(
          mover.mesh.position.x + keyDir.x,
          mover.mesh.position.y,
          mover.mesh.position.z + keyDir.z
        );
        movingNow = true;
      } else if (mover.clickTarget) {
        const dxTarget = mover.clickTarget.x - mover.mesh.position.x;
        const dzTarget = mover.clickTarget.z - mover.mesh.position.z;
        const horizDist = Math.hypot(dxTarget, dzTarget);

        if (horizDist < 0.18) {
          mover.mesh.position.x = mover.clickTarget.x;
          mover.mesh.position.z = mover.clickTarget.z;
          mover.mesh.position.y = getGroundHeightAt(mover.mesh.position.x, mover.mesh.position.z);

          if (mover.clickQueue && mover.clickQueue.length > 0) {
            mover.clickTarget = mover.clickQueue.shift();
            movingNow = true;
          } else {
            mover.clickTarget = null;
            mover.isMoving = false;
            if (targetMarker) targetMarker.visible = false;
          }
        } else {
          movingNow = true;
          const step = Math.min(horizDist, mover.speed * deltaTime);
          const nextX = mover.mesh.position.x + (dxTarget / horizDist) * step;
          const nextZ = mover.mesh.position.z + (dzTarget / horizDist) * step;
          const clampedNext = clampToWalkableXZ(nextX, nextZ);
          mover.mesh.position.set(clampedNext.x, clampedNext.y, clampedNext.z);
          mover.mesh.lookAt(mover.clickTarget.x, mover.mesh.position.y, mover.clickTarget.z);
        }
      } else {
        mover.mesh.position.y = getGroundHeightAt(mover.mesh.position.x, mover.mesh.position.z);
      }

      checkPlayerStampCollision(mover.mesh.position.x, mover.mesh.position.z);
    } else {
      movingNow = true;
      const target = mover.waypoints[mover.targetIndex];
      const moveVec = new THREE.Vector3().subVectors(target, mover.mesh.position);
      const distance = moveVec.length();

      if (distance < 0.15) {
        mover.targetIndex += mover.direction;
        if (mover.targetIndex >= mover.waypoints.length) {
          mover.direction = -1;
          mover.targetIndex = mover.waypoints.length - 2;
        } else if (mover.targetIndex < 0) {
          mover.direction = 1;
          mover.targetIndex = 1;
        }
      } else {
        moveVec.normalize();
        const step = Math.min(distance, mover.speed * deltaTime);
        mover.mesh.position.addScaledVector(moveVec, step);
        mover.mesh.lookAt(target.x, mover.mesh.position.y, target.z);
      }
    }

    animateLimbs(mover, movingNow, deltaTime);

    if (mover.pet) {
      const forwardDir = new THREE.Vector3(0, 0, 1).applyQuaternion(mover.mesh.quaternion);
      const rightDir = new THREE.Vector3(1, 0, 0).applyQuaternion(mover.mesh.quaternion);
      const followTarget = mover.mesh.position.clone()
        .addScaledVector(forwardDir, -0.75)
        .addScaledVector(rightDir, 0.45);
      mover.pet.mesh.position.lerp(followTarget, Math.min(1, deltaTime * 6));
      mover.pet.mesh.lookAt(mover.mesh.position.x, mover.mesh.position.y, mover.mesh.position.z);
      mover.pet.phase += deltaTime * 10;
      if (mover.pet.tail) mover.pet.tail.rotation.z = Math.sin(mover.pet.phase) * 0.45;
    }
  });

  remotePlayers.forEach((entry) => {
    const mover = entry.mover;
    if (!mover || !mover.mesh) return;
    const dist = mover.mesh.position.distanceTo(mover.remoteTargetPos);
    const isRemoteMoving = dist > 0.03;

    mover.mesh.position.lerp(mover.remoteTargetPos, Math.min(1, deltaTime * 12));
    mover.mesh.rotation.y = mover.remoteTargetFacing;
    animateLimbs(mover, isRemoteMoving, deltaTime);
  });

  floatingProps.forEach(prop => {
    prop.phase += deltaTime * 2.2;
    prop.mesh.position.y = prop.baseY + Math.sin(prop.phase) * 0.08;
    prop.mesh.rotation.y += deltaTime * 0.4;
  });
}

// 輔助函式：控制角色手腳關節擺動動畫
function animateLimbs(mover, movingNow, deltaTime) {
  if (movingNow) {
    mover.phase += deltaTime * mover.speed * 3.5;
    if (mover.isCyclist) {
      if (mover.frontWheel) mover.frontWheel.rotation.x += deltaTime * mover.speed * 2.5;
      if (mover.backWheel) mover.backWheel.rotation.x += deltaTime * mover.speed * 2.5;
      const pedalAngle = Math.sin(mover.phase) * 0.42;
      if (mover.leftLegJoint) mover.leftLegJoint.rotation.x = pedalAngle;
      if (mover.rightLegJoint) mover.rightLegJoint.rotation.x = -pedalAngle;
      if (mover.leftArmJoint) mover.leftArmJoint.rotation.x = -pedalAngle * 0.25;
      if (mover.rightArmJoint) mover.rightArmJoint.rotation.x = pedalAngle * 0.25;
    } else {
      const legSwing = Math.sin(mover.phase) * 0.58;
      const armSwing = -Math.sin(mover.phase) * 0.48;
      if (mover.leftLegJoint) mover.leftLegJoint.rotation.x = legSwing;
      if (mover.rightLegJoint) mover.rightLegJoint.rotation.x = -legSwing;
      if (mover.leftArmJoint) mover.leftArmJoint.rotation.x = armSwing;
      if (mover.rightArmJoint) mover.rightArmJoint.rotation.x = -armSwing;
    }
  } else {
    if (mover.leftLegJoint) mover.leftLegJoint.rotation.x *= 0.82;
    if (mover.rightLegJoint) mover.rightLegJoint.rotation.x *= 0.82;
    if (mover.leftArmJoint) mover.leftArmJoint.rotation.x *= 0.82;
    if (mover.rightArmJoint) mover.rightArmJoint.rotation.x *= 0.82;
  }
}

window.buildScene = buildScene;
window.updateScene = updateScene;
window.applyPlayerCustomization = applyPlayerCustomization;
window.setPlayerMoveTarget = setPlayerMoveTarget;
window.getGroundHeightAt = getGroundHeightAt;
window.STAMP_SPOTS = STAMP_SPOTS;
window.stampState = stampState;
window.movePlayerToStampSpot = movePlayerToStampSpot;
window.projectWorldToScreen = projectWorldToScreen;
window.syncRemotePlayersFromMP = syncRemotePlayersFromMP;
window.getLocalPlayerTransform = getLocalPlayerTransform;
window.resetAllStampCircles = resetAllStampCircles;