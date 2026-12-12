// 共用伺服器主機網址
const SERVER_URL = 'https://cfchen58.synology.me:3443';

// 宣告 Three.js 場景、透視攝影機與渲染器變數
let scene, camera, renderer;

// 宣告控制攝影機距離與縮放的 ViewSize 變數
let ViewSize = 28;

// 宣告攝影機水平旋轉方位角（單位：度）
let yawDeg = 45;

// 宣告攝影機俯視仰角（單位：度，限制在 15 度到 90 度之間）
let pitchDeg = 45;

// 宣告記錄上一次滑鼠座標變數
let prevMouseX = null;
let prevMouseY = null;

// 宣告滑鼠按下與拖曳狀態變數
let pressStartX = 0;
let pressStartY = 0;
let isLeftDragging = false;
let hasDraggedDistance = false;

// 宣告 Raycaster 用於滑鼠點擊場景地面計算 3D 移動目標點
let raycaster = null;
let pointerNDC = null;

// 宣告計時器變數
let clock;

// 宣告場景初始化完成旗標
let isSceneReady = false;

// 記錄目前按住的鍵盤按鍵（供 WASD 與方向鍵自由走動使用）
window.activeKeys = {};

// 玩家狀態與同步紀錄
let currentRoleId = 0;
let currentNickname = '玩家';
let myPlayerId = null;
let lastSentMoveStr = '';

// 使用匯入的 MP 模組連線到老師共用伺服器
function setupMPConnection() {
  if (typeof MP === 'undefined') {
    updateMPStatusText('MP 模組尚未載入（單機模式）', '#d97706');
    return;
  }

  updateMPStatusText('正在連線共用主機...', '#0284c7');

  const connectResult = MP.connect(SERVER_URL, {
    nickname: currentNickname,
    roleId: currentRoleId
  });

  if (connectResult && typeof connectResult === 'object' && connectResult.id) {
    myPlayerId = connectResult.id;
  }

  // 監聽 players 事件：同步其他線上玩家位置與狀態
  MP.on('players', (playersData) => {
    const count = Array.isArray(playersData)
      ? playersData.length
      : (playersData && typeof playersData === 'object' ? Object.keys(playersData).length : 0);
    updateMPStatusText(`已連線共用主機｜線上 ${count} 人`, '#16a34a');

    if (typeof window.syncRemotePlayersFromMP === 'function') {
      window.syncRemotePlayersFromMP(playersData, myPlayerId);
    }
  });

  // 監聽自訂訊息
  if (typeof MP.onMessage === 'function') {
    MP.onMessage((msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'reset_game') {
        if (typeof window.resetAllStampCircles === 'function') {
          window.resetAllStampCircles();
        }
        appendChatLog('系統', '遊戲進度已重設');
      } else if (msg.nickname || msg.text) {
        appendChatLog(msg.nickname || '玩家', msg.text || '');
      }
    });
  }

  // 每 0.1 秒透過 MP.move 同步玩家位置 (x, z, facing)
  setInterval(() => {
    if (typeof MP.move !== 'function') return;
    if (typeof window.getLocalPlayerTransform !== 'function') return;
    const pos = window.getLocalPlayerTransform();
    const snapshot = `${pos.x},${pos.z},${pos.facing}`;
    if (snapshot !== lastSentMoveStr) {
      lastSentMoveStr = snapshot;
      MP.move(pos.x, pos.z, pos.facing);
    }
  }, 100);
}

// 提供給 scene.js 呼叫：透過 MP.progress 同步集章／答題進度
window.reportProgressToMP = function (correctCount, firstTryCount) {
  if (typeof MP === 'undefined' || typeof MP.progress !== 'function') return;
  MP.progress({
    correctCount: correctCount,
    firstTryCount: firstTryCount
  });
};

// 更新左上角連線狀態顯示
function updateMPStatusText(text, colorHex) {
  const el = document.getElementById('mp-status-text');
  if (!el) return;
  el.textContent = text;
  el.style.color = colorHex;
}

// 在右上角聊天／動態面板新增一則訊息
function appendChatLog(sender, text) {
  const box = document.getElementById('mp-chat-log');
  if (!box || !text) return;
  const line = document.createElement('div');
  line.style.marginBottom = '4px';
  line.style.fontSize = '12px';
  line.style.lineHeight = '1.35';
  line.innerHTML = `<b style="color:#0369a1;">${escapeHtml(sender)}：</b><span style="color:#1e293b;">${escapeHtml(text)}</span>`;
  box.appendChild(line);
  box.scrollTop = box.scrollHeight;
}

// 簡單轉義 HTML 字元避免 XSS
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// 建立右上角集章進度與 MP.chat 聊天面板
function createMultiplayerPanelUI() {
  if (document.getElementById('mp-side-panel')) return;

  const panel = document.createElement('div');
  panel.id = 'mp-side-panel';
  panel.style.position = 'fixed';
  panel.style.top = '16px';
  panel.style.right = '16px';
  panel.style.zIndex = '20';
  panel.style.background = 'rgba(255, 255, 255, 0.92)';
  panel.style.backdropFilter = 'blur(8px)';
  panel.style.padding = '14px 16px';
  panel.style.borderRadius = '12px';
  panel.style.boxShadow = '0 8px 24px rgba(0, 0, 0, 0.14)';
  panel.style.fontFamily = '"Noto Sans TC", sans-serif';
  panel.style.fontSize = '13px';
  panel.style.color = '#1e293b';
  panel.style.width = '245px';

  panel.innerHTML = `
    <div style="font-weight:700;font-size:15px;margin-bottom:8px;color:#0f172a;">🗺️ 集章進度與聊天</div>
    <div id="stamp-progress-bar" style="margin-bottom:8px;padding:6px 8px;background:#f8fafc;border-radius:8px;font-size:12px;color:#334155;">
      目前集章進度：<b>0 / 6 站</b>
    </div>
    <div id="stamp-spot-desc" style="margin-bottom:10px;font-size:11px;color:#64748b;line-height:1.4;">
      在陸地或橋面上自由走動，走進橘色圓圈即可集章！
    </div>
    <div id="mp-chat-log" style="height:110px;overflow-y:auto;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:6px 8px;margin-bottom:8px;">
      <div style="color:#94a3b8;font-size:11px;">已連線至共用主機，可發送訊息交流</div>
    </div>
    <div style="display:flex;gap:6px;">
      <input id="mp-chat-input" type="text" placeholder="輸入訊息..." maxlength="80" style="flex:1;padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;" />
      <button id="mp-chat-send-btn" type="button" style="padding:5px 10px;border:none;border-radius:6px;background:#0284c7;color:#fff;font-size:12px;font-weight:600;cursor:pointer;">送出</button>
    </div>
  `;

  document.body.appendChild(panel);

  ['mousedown', 'mouseup', 'mousemove', 'wheel', 'click', 'keydown'].forEach(evtName => {
    panel.addEventListener(evtName, e => e.stopPropagation());
  });

  if (window.stampState) {
    window.stampState.onUpdate = (info) => {
      const progEl = document.getElementById('stamp-progress-bar');
      const descEl = document.getElementById('stamp-spot-desc');
      if (progEl) {
        progEl.innerHTML = info.isCompleted
          ? `目前集章進度：<b style="color:#16a34a;">${info.count} / ${info.total} 站（已完成！）</b>`
          : `目前集章進度：<b>${info.count} / ${info.total} 站</b>`;
      }
      if (descEl && info.activeSpot) {
        descEl.innerHTML = `<b style="color:#0f172a;">[${info.activeSpot.code}] ${info.activeSpot.name}</b>：${info.activeSpot.desc}`;
      }
    };
  }

  const sendChat = () => {
    const input = document.getElementById('mp-chat-input');
    if (!input) return;
    const text = input.value.trim();
    if (!text) return;
    if (typeof MP !== 'undefined' && typeof MP.chat === 'function') {
      MP.chat(text);
    } else if (typeof MP !== 'undefined' && typeof MP.send === 'function') {
      MP.send({ nickname: currentNickname, text: text });
    }
    appendChatLog(currentNickname, text);
    input.value = '';
  };

  document.getElementById('mp-chat-send-btn').addEventListener('click', sendChat);
  document.getElementById('mp-chat-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendChat();
  });
}

// 建立左上角玩家角色設定面板
function createPlayerCustomizationUI() {
  if (document.getElementById('player-customizer-panel')) return;

  const panel = document.createElement('div');
  panel.id = 'player-customizer-panel';
  panel.style.position = 'fixed';
  panel.style.top = '16px';
  panel.style.left = '16px';
  panel.style.zIndex = '20';
  panel.style.background = 'rgba(255, 255, 255, 0.92)';
  panel.style.backdropFilter = 'blur(8px)';
  panel.style.padding = '14px 16px';
  panel.style.borderRadius = '12px';
  panel.style.boxShadow = '0 8px 24px rgba(0, 0, 0, 0.14)';
  panel.style.fontFamily = '"Noto Sans TC", sans-serif';
  panel.style.fontSize = '13px';
  panel.style.color = '#1e293b';
  panel.style.minWidth = '225px';

  panel.innerHTML = `
    <div style="font-weight:700;font-size:15px;margin-bottom:4px;color:#0f172a;">玩家角色設定</div>
    <div id="mp-status-text" style="font-size:11px;color:#64748b;margin-bottom:8px;">準備連線共用主機...</div>
    <label style="display:block;margin-bottom:8px;">
      玩家暱稱：
      <input id="cfg-nickname" type="text" value="玩家" maxlength="12" style="width:118px;padding:3px 6px;border:1px solid #cbd5e1;border-radius:6px;" />
    </label>
    <label style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
      <span>角色編號：</span>
      <select id="cfg-role-id" style="padding:3px 6px;border:1px solid #cbd5e1;border-radius:6px;">
        <option value="0">0 號（海藍探險家）</option>
        <option value="1">1 號（珊瑚紅水手）</option>
        <option value="2">2 號（森林綠旅人）</option>
        <option value="3">3 號（紫羅蘭學者）</option>
        <option value="4">4 號（暖陽橘領航員）</option>
      </select>
    </label>
    <label style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
      <span>上衣顏色：</span>
      <input id="cfg-shirt" type="color" value="#1e88e5" style="border:none;background:none;cursor:pointer;width:36px;height:24px;" />
    </label>
    <label style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
      <span>頭髮顏色：</span>
      <input id="cfg-hair" type="color" value="#3e2723" style="border:none;background:none;cursor:pointer;width:36px;height:24px;" />
    </label>
    <label style="display:flex;align-items:center;gap:6px;margin-bottom:6px;cursor:pointer;">
      <input id="cfg-hat" type="checkbox" checked />
      <span>是否戴帽子</span>
    </label>
    <label style="display:flex;align-items:center;gap:6px;margin-bottom:6px;cursor:pointer;">
      <input id="cfg-backpack" type="checkbox" checked />
      <span>是否背背包</span>
    </label>
    <label style="display:flex;align-items:center;gap:6px;margin-bottom:10px;cursor:pointer;">
      <input id="cfg-pet" type="checkbox" checked />
      <span>是否帶著寵物</span>
    </label>
    <button id="cfg-apply-btn" type="button" style="width:100%;padding:7px 10px;border:none;border-radius:8px;background:#0284c7;color:#fff;font-weight:600;cursor:pointer;">套用角色設定</button>
    <div style="margin-top:8px;font-size:11px;color:#475569;line-height:1.45;">
      • WASD / 方向鍵：陸地與橋上自由走動<br/>
      • 點擊場景地點：玩家自動過橋移動<br/>
      • 左鍵拖曳：旋轉視角｜滾輪：縮放
    </div>
  `;

  document.body.appendChild(panel);

  ['mousedown', 'mouseup', 'mousemove', 'wheel', 'click', 'keydown'].forEach(evtName => {
    panel.addEventListener(evtName, e => e.stopPropagation());
  });

  const applyBtn = document.getElementById('cfg-apply-btn');
  applyBtn.addEventListener('click', () => {
    const nicknameRaw = document.getElementById('cfg-nickname').value;
    currentNickname = Array.from((nicknameRaw || '玩家').trim()).slice(0, 12).join('') || '玩家';
    currentRoleId = Number(document.getElementById('cfg-role-id').value) || 0;

    const shirtColor = parseInt(document.getElementById('cfg-shirt').value.replace('#', ''), 16);
    const hairColor = parseInt(document.getElementById('cfg-hair').value.replace('#', ''), 16);
    const hasHat = document.getElementById('cfg-hat').checked;
    const hasBackpack = document.getElementById('cfg-backpack').checked;
    const hasPet = document.getElementById('cfg-pet').checked;

    if (typeof window.applyPlayerCustomization === 'function') {
      window.applyPlayerCustomization({
        nickname: currentNickname,
        shirtColor: shirtColor,
        hairColor: hairColor,
        hatColor: 0xffca28,
        hasHat: hasHat,
        hasBackpack: hasBackpack,
        hasPet: hasPet,
        petColor: 0xff8a65
      });
    }

    if (typeof MP !== 'undefined' && typeof MP.send === 'function') {
      MP.send({
        type: 'player_profile',
        nickname: currentNickname,
        roleId: currentRoleId
      });
    }
    if (typeof MP !== 'undefined' && typeof MP.move === 'function' && typeof window.getLocalPlayerTransform === 'function') {
      const pos = window.getLocalPlayerTransform();
      MP.move(pos.x, pos.z, pos.facing);
    }
  });
}

// 註冊鍵盤按下與放開監聽
function setupKeyboardControls() {
  window.addEventListener('keydown', e => {
    const tag = document.activeElement ? document.activeElement.tagName : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
      e.preventDefault();
    }
    window.activeKeys[e.code] = true;
  });

  window.addEventListener('keyup', e => {
    window.activeKeys[e.code] = false;
  });

  window.addEventListener('blur', () => {
    window.activeKeys = {};
  });
}

// p5.js 初始化函式
function setup() {
  let cnv = createCanvas(windowWidth, windowHeight);
  cnv.style('display', 'none');

  if (typeof THREE === 'undefined') {
    console.error('THREE 未載入，請檢查 index.html 的 Three.js script 連結');
    return;
  }
  if (typeof window.buildScene !== 'function') {
    console.error('找不到 window.buildScene，請確認 scene.js 在 sketch.js 之前載入');
    return;
  }

  clock = new THREE.Clock();
  raycaster = new THREE.Raycaster();
  pointerNDC = new THREE.Vector2();

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdbeeff);
  scene.fog = new THREE.Fog(0xdbeeff, 45, 115);

  camera = new THREE.PerspectiveCamera(45, windowWidth / windowHeight, 0.1, 500);
  updateCameraPosition();

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(windowWidth, windowHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.position = 'fixed';
  renderer.domElement.style.top = '0';
  renderer.domElement.style.left = '0';
  renderer.domElement.style.zIndex = '1';
  document.body.appendChild(renderer.domElement);

  setupLights();
  window.buildScene(scene, camera);
  createPlayerCustomizationUI();
  createMultiplayerPanelUI();
  setupKeyboardControls();
  setupMPConnection();
  isSceneReady = true;
}

// 設定環境光與平行太陽光
function setupLights() {
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0xb0bec5, 0.65);
  hemiLight.position.set(0, 40, 0);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xfffdf5, 0.85);
  dirLight.position.set(22, 35, 18);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 2048;
  dirLight.shadow.mapSize.height = 2048;

  const d = 28;
  dirLight.shadow.camera.left = -d;
  dirLight.shadow.camera.right = d;
  dirLight.shadow.camera.top = d;
  dirLight.shadow.camera.bottom = -d;
  dirLight.shadow.camera.near = 5;
  dirLight.shadow.camera.far = 90;
  dirLight.shadow.bias = -0.0005;
  scene.add(dirLight);
}

// 依據 ViewSize、yawDeg 與 pitchDeg 更新攝影機座標
function updateCameraPosition() {
  if (!camera) return;
  const pitchRad = radians(pitchDeg);
  const yawRad = radians(yawDeg);
  const radius = ViewSize * 1.45;
  const horizDist = radius * cos(pitchRad);
  const camY = radius * sin(pitchRad);
  const camX = horizDist * sin(yawRad);
  const camZ = horizDist * cos(yawRad);

  camera.position.set(camX, camY, camZ);
  camera.lookAt(0, 0, 0);
}

// 計算滑鼠點擊螢幕座標對應到地面／橋面高度平面的 3D 世界座標
function getClickedGroundPoint(screenX, screenY) {
  if (!camera || !raycaster || !pointerNDC) return null;
  pointerNDC.x = (screenX / windowWidth) * 2 - 1;
  pointerNDC.y = -(screenY / windowHeight) * 2 + 1;
  raycaster.setFromCamera(pointerNDC, camera);

  const basePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(basePlane, hitPoint)) return null;

  if (typeof window.getGroundHeightAt === 'function') {
    const deckY = window.getGroundHeightAt(hitPoint.x, hitPoint.z);
    if (deckY > 0.01) {
      const deckPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -deckY);
      const deckHit = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(deckPlane, deckHit)) {
        return deckHit;
      }
    }
  }
  return hitPoint;
}

// p5.js 滑鼠按下事件
function mousePressed() {
  pressStartX = mouseX;
  pressStartY = mouseY;
  hasDraggedDistance = false;
  if (mouseButton === LEFT) {
    isLeftDragging = true;
    prevMouseX = mouseX;
  }
}

// p5.js 滑鼠放開事件
function mouseReleased() {
  const moveDist = dist(pressStartX, pressStartY, mouseX, mouseY);
  if (mouseButton === LEFT && moveDist < 6 && !hasDraggedDistance) {
    const worldPt = getClickedGroundPoint(mouseX, mouseY);
    if (worldPt && typeof window.setPlayerMoveTarget === 'function') {
      window.setPlayerMoveTarget(worldPt);
    }
  }
  if (mouseButton === LEFT) {
    isLeftDragging = false;
    prevMouseX = null;
  }
}

// p5.js 滑鼠移動事件
function mouseMoved() {
  if (prevMouseY === null) {
    prevMouseY = mouseY;
    prevMouseX = mouseX;
    return;
  }
  const dy = mouseY - prevMouseY;
  pitchDeg = constrain(pitchDeg - dy * 0.25, 15, 90);
  prevMouseY = mouseY;

  if (isLeftDragging && prevMouseX !== null) {
    const dx = mouseX - prevMouseX;
    if (abs(mouseX - pressStartX) > 6 || abs(mouseY - pressStartY) > 6) {
      hasDraggedDistance = true;
    }
    yawDeg -= dx * 0.35;
    prevMouseX = mouseX;
  }
  updateCameraPosition();
}

// p5.js 滑鼠拖曳事件
function mouseDragged() {
  hasDraggedDistance = true;
  mouseMoved();
}

// p5.js 主繪圖迴圈
function draw() {
  if (!isSceneReady || !scene || !camera || !renderer || !clock) return;
  const deltaTime = clock.getDelta();
  if (typeof window.updateScene === 'function') {
    window.updateScene(deltaTime);
  }
  renderer.render(scene, camera);
}

// p5.js 滑鼠滾輪事件
function mouseWheel(event) {
  ViewSize += event.delta * 0.02;
  ViewSize = constrain(ViewSize, 10, 65);
  updateCameraPosition();
  return false;
}

// p5.js 視窗大小改變事件
function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  if (!camera || !renderer) return;
  camera.aspect = windowWidth / windowHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(windowWidth, windowHeight);
}