// ------------------ 설정 ------------------
const MODEL_URL = "./model/model.json";
const CONF_THRESHOLD = 0.4;

let model;
let video = document.getElementById("video");
let canvas = document.getElementById("canvas");
let ctx = canvas.getContext("2d");

let statusEl = document.getElementById("status");
let fpsEl = document.getElementById("fps");
let lastConfEl = document.getElementById("last-conf");
let lastDetectTimeEl = document.getElementById("last-detect-time");

let lastSpeak = 0;
let lastFrameTime = performance.now();

// ------------------ 1. 모델 로딩 ------------------
window.addEventListener("load", async () => {
  try {
    statusEl.textContent = "모델 로딩 중...";
    model = await tf.loadGraphModel(MODEL_URL);
    statusEl.textContent = "모델 로딩 완료! 카메라 켜기 버튼을 누르세요.";
    document.getElementById("startBtn").disabled = false;
  } catch (e) {
    console.error(e);
    statusEl.textContent = "모델 로딩 실패: " + e.message;
  }
});

// ------------------ 2. 카메라 시작 ------------------
document.getElementById("startBtn").addEventListener("click", async () => {
  statusEl.textContent = "카메라 준비 중...";

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false,
    });

    video.srcObject = stream;

    video.onloadedmetadata = () => {
      video.play();
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      statusEl.textContent = "탐지 중...";
      requestAnimationFrame(detectLoop);
    };
  } catch (e) {
    alert("카메라 사용 불가: " + e.message);
    statusEl.textContent = "카메라 사용 불가: " + e.name;
  }
});

// ------------------ 3. 추론 루프 ------------------
async function detectLoop(now) {
  if (!model) {
    requestAnimationFrame(detectLoop);
    return;
  }

  // FPS 계산
  const dt = now - lastFrameTime;
  lastFrameTime = now;
  const fps = (1000 / dt).toFixed(1);
  fpsEl.textContent = fps;

  // 전처리
  const input = tf.tidy(() => {
    let img = tf.browser.fromPixels(video);
    img = tf.image.resizeBilinear(img, [640, 640]);
    img = img.expandDims(0).div(255);
    return img;
  });

  let output = await model.executeAsync(input);
  let pred = Array.isArray(output) ? output[0] : output;

  const predictions = await pred.array();
  const det = predictions[0]; // shape: [N, 6]

  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  let detected = false;
  let bestConf = 0;

  // ------------------ 바운딩 박스 ------------------
  for (let i = 0; i < det.length; i++) {
    const [cx, cy, w, h, conf, cls] = det[i];

    if (conf < CONF_THRESHOLD) continue;

    detected = true;
    if (conf > bestConf) bestConf = conf;

    // YOLO 좌표 → 실제 이미지 좌표 변환
    const x = (cx - w / 2) * canvas.width;
    const y = (cy - h / 2) * canvas.height;
    const bw = w * canvas.width;
    const bh = h * canvas.height;

    // 박스 그리기
    ctx.strokeStyle = "lime";
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, bw, bh);

    // 텍스트
    ctx.fillStyle = "lime";
    ctx.font = "18px Arial";
    ctx.fillText(`Socket ${conf.toFixed(2)}`, x, y > 20 ? y - 5 : y + 20);
  }

  // ------------------ 처리 정보 업데이트 ------------------
  if (detected) {
    lastConfEl.textContent = bestConf.toFixed(3);
    lastDetectTimeEl.textContent = new Date().toLocaleTimeString("ko-KR");
    speakOnce();
  } else {
    lastConfEl.textContent = "-";
  }

  tf.dispose([input, output, pred]);
  requestAnimationFrame(detectLoop);
}

// ------------------ 4. 음성 안내 ------------------
function speakOnce() {
  const now = Date.now();
  if (now - lastSpeak < 3000) return;

  lastSpeak = now;
  if (!("speechSynthesis" in window)) return;

  const t = new SpeechSynthesisUtterance("콘센트가 감지되었습니다.");
  t.lang = "ko-KR";
  window.speechSynthesis.speak(t);
}
