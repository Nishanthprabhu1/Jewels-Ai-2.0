/* script.js - Jewels-Ai Atelier: Face (Earrings/Chains) + Hand (Rings/Bangles) */

/* --- CONFIGURATION --- */
const API_KEY = "AIzaSyAXG3iG2oQjUA_BpnO8dK8y-MHJ7HLrhyE"; 

const UPLOAD_SCRIPT_URL = "https://script.google.com/macros/s/AKfycby96W9Mf1fvsfdp7dpzRCEiQEvFEg3ZiSa-iEnYgbr4Zu2bC7IcQVMTxudp4QDofAg3/exec";

// UPDATED FOLDER IDs provided by User
const DRIVE_FOLDERS = {
  earrings: "1eftKhpOHbCj8hzO11-KioFv03g0Yn61n",
  chains: "1G136WEiA9QBSLtRk0LW1fRb3HDZb4VBD",
  rings: "1iB1qgTE-Yl7w-CVsegecniD_DzklQk90",
  bangles: "1d2b7I8XlhIEb8S_eXnRFBEaNYSwngnba"
};

/* Asset Cache */
const JEWELRY_ASSETS = {};
const PRELOADED_IMAGES = {}; 

/* --- 1. PRELOAD WATERMARK --- */
const watermarkImg = new Image();
watermarkImg.src = 'logo_watermark.png'; 

/* DOM Elements */
const videoElement = document.getElementById('webcam');
const canvasElement = document.getElementById('overlay');
const canvasCtx = canvasElement.getContext('2d');
const loadingStatus = document.getElementById('loading-status');

/* Hide Gesture Indicator */
const gestureIndicator = document.getElementById('gesture-indicator');
if (gestureIndicator) gestureIndicator.style.display = 'none';
const indicatorDot = document.getElementById('indicator-dot');

/* App State */
// Added ringImg and bangleImg, renamed necklace to chain for consistency
let earringImg = null, chainImg = null, ringImg = null, bangleImg = null;
let currentType = '';
let isProcessingHand = false, isProcessingFace = false;

// Gesture State
let lastGestureTime = 0;
const GESTURE_COOLDOWN = 800; 
let previousHandX = null;     

// Render State (To prevent flickering between Face and Hand callbacks)
let latestFaceResults = null;
let latestHandResults = null;

/* Try All / Gallery State */
let autoTryRunning = false;
let autoSnapshots = [];
let autoTryIndex = 0;
let autoTryTimeout = null;
let currentPreviewData = { url: null, name: 'Jewels-Ai_look.png' }; 

/* WhatsApp Modal State */
let pendingDownloadAction = null; 

/* --- GOOGLE DRIVE IMAGE FETCHING --- */
async function fetchFromDrive(category) {
    if (JEWELRY_ASSETS[category]) return;

    const folderId = DRIVE_FOLDERS[category];
    if (!folderId) {
        console.error("Folder ID not found for:", category);
        return;
    }

    loadingStatus.style.display = 'block';
    loadingStatus.textContent = "Fetching Designs...";

    try {
        const query = `'${folderId}' in parents and trashed = false and mimeType contains 'image/'`;
        const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id,name,thumbnailLink)&key=${API_KEY}`;
        
        const response = await fetch(url);
        const data = await response.json();

        if (data.error) throw new Error(data.error.message);

        JEWELRY_ASSETS[category] = data.files.map(file => {
            const highResSource = file.thumbnailLink 
                ? file.thumbnailLink.replace(/=s\d+$/, "=s3000") 
                : `https://drive.google.com/uc?export=view&id=${file.id}`;

            return { id: file.id, name: file.name, src: highResSource };
        });
        loadingStatus.style.display = 'none';
    } catch (err) {
        console.error("Drive API Error:", err);
        loadingStatus.textContent = "Error Loading Images";
        alert("Failed to load images. Check console.");
    }
}

/* --- PRELOADER --- */
async function preloadCategory(type) {
    await fetchFromDrive(type);
    if (!JEWELRY_ASSETS[type]) return;

    if (!PRELOADED_IMAGES[type]) {
        PRELOADED_IMAGES[type] = [];
        const files = JEWELRY_ASSETS[type];
        const promises = files.map(file => {
            return new Promise((resolve) => {
                const img = new Image();
                img.crossOrigin = 'anonymous'; 
                img.onload = () => resolve(img);
                img.onerror = () => resolve(null); 
                img.src = file.src;
                PRELOADED_IMAGES[type].push(img);
            });
        });
        loadingStatus.style.display = 'block';
        loadingStatus.textContent = "Downloading Assets...";
        await Promise.all(promises);
        loadingStatus.style.display = 'none';
    }
}

/* --- WHATSAPP LEAD GEN LOGIC --- */
function requestWhatsApp(actionType) {
    pendingDownloadAction = actionType;
    document.getElementById('whatsapp-modal').style.display = 'flex';
}

function closeWhatsAppModal() {
    document.getElementById('whatsapp-modal').style.display = 'none';
    pendingDownloadAction = null;
}

function confirmWhatsAppDownload() {
    const phoneInput = document.getElementById('user-phone');
    const phone = phoneInput.value.trim();

    if (phone.length < 5) { 
        alert("Please enter a valid WhatsApp number.");
        return;
    }

    document.getElementById('whatsapp-modal').style.display = 'none';
    const overlay = document.getElementById('process-overlay');
    const spinner = document.getElementById('process-spinner');
    const text = document.getElementById('process-text');
    
    overlay.style.display = 'flex';
    spinner.style.display = 'block';
    text.innerText = "Processing Download...";

    uploadToDrive(phone);

    setTimeout(() => {
        if (pendingDownloadAction === 'single') {
            performSingleDownload();
        } else if (pendingDownloadAction === 'zip') {
            performZipDownload();
        }
        setTimeout(() => { overlay.style.display = 'none'; }, 2500);
    }, 1500);
}

function uploadToDrive(phone) {
    if (pendingDownloadAction === 'single') {
        sendDataToScript(phone, currentPreviewData.url, currentPreviewData.name);
    } 
    else if (pendingDownloadAction === 'zip') {
        autoSnapshots.forEach((item) => {
            sendDataToScript(phone, item.url, item.name);
        });
    }
}

function sendDataToScript(phone, base64Data, filename) {
    fetch(UPLOAD_SCRIPT_URL, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            phone: phone,
            image: base64Data,
            filename: filename
        })
    }).then(() => console.log(`Sent ${filename} to Drive`))
      .catch(err => console.error("Upload failed", err));
}

/* --- DOWNLOAD FUNCTIONS --- */
function downloadSingleSnapshot() {
    if(currentPreviewData && currentPreviewData.url) {
        requestWhatsApp('single'); 
    }
}

function downloadAllAsZip() {
    if (autoSnapshots.length === 0) {
        alert("No images to download!");
        return;
    }
    requestWhatsApp('zip'); 
}

function performSingleDownload() {
    saveAs(currentPreviewData.url, currentPreviewData.name);
}

function performZipDownload() {
    const zip = new JSZip();
    const folder = zip.folder("Jewels-Ai_Collection");

    autoSnapshots.forEach((item) => {
        const base64Data = item.url.replace(/^data:image\/(png|jpg);base64,/, "");
        folder.file(item.name, base64Data, {base64: true});
    });

    zip.generateAsync({type:"blob"}).then(function(content) {
        saveAs(content, "Jewels-Ai_Collection.zip"); 
    });
}

/* --- SHARE FUNCTION --- */
async function shareSingleSnapshot() {
    if(!currentPreviewData.url) return;
    const response = await fetch(currentPreviewData.url);
    const blob = await response.blob();
    const file = new File([blob], currentPreviewData.name, { type: "image/png" });
    
    if (navigator.share) {
        try {
            await navigator.share({
                title: 'My Jewels-Ai Look', 
                text: 'Check out this jewelry I tried on virtually!',
                files: [file]
            });
        } catch (err) { console.warn("Share failed:", err); }
    } else {
        alert("Sharing not supported. Please Download.");
    }
}

/* --- CORE APP LOGIC (CAMERA & AI) --- */

// Hand Tracking Setup
const hands = new Hands({ locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}` });
hands.setOptions({ maxNumHands: 1, modelComplexity: 1, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
hands.onResults((results) => {
  isProcessingHand = false; 
  latestHandResults = results; // Store for render loop

  const hasHand = results.multiHandLandmarks && results.multiHandLandmarks.length > 0;
  if (!hasHand) previousHandX = null;

  // Gesture Logic for Swiping
  if (!hasHand || autoTryRunning) return;
  const now = Date.now();
  if (now - lastGestureTime < GESTURE_COOLDOWN) return;
  const landmarks = results.multiHandLandmarks[0];
  const indexTip = landmarks[8]; 
  const currentX = indexTip.x;   

  if (previousHandX !== null) {
      const diff = currentX - previousHandX;
      if (diff < -0.04) { navigateJewelry(1); lastGestureTime = now; flashIndicator("#d4af37"); previousHandX = null; } 
      else if (diff > 0.04) { navigateJewelry(-1); lastGestureTime = now; flashIndicator("#d4af37"); previousHandX = null; }
  }
  if (now - lastGestureTime > 100) previousHandX = currentX;
});

// Face Tracking Setup
const faceMesh = new FaceMesh({ locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}` });
faceMesh.setOptions({ refineLandmarks: true, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
faceMesh.onResults((results) => {
  isProcessingFace = false;
  latestFaceResults = results; // Store for render loop
  
  if(loadingStatus.style.display !== 'none' && loadingStatus.textContent === "Loading AI Models...") loadingStatus.style.display = 'none';
});

/* --- CENTRALIZED RENDERING LOOP --- */
// This draws both Face and Hand items on the same canvas frame
function drawCanvas() {
    canvasElement.width = videoElement.videoWidth;
    canvasElement.height = videoElement.videoHeight;
    
    canvasCtx.save();
    canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);
    canvasCtx.translate(canvasElement.width, 0);
    canvasCtx.scale(-1, 1);

    // 1. Draw FACE Jewelry (Earrings & Chains)
    if (latestFaceResults && latestFaceResults.multiFaceLandmarks && latestFaceResults.multiFaceLandmarks[0]) {
        const lm = latestFaceResults.multiFaceLandmarks[0];
        const leftEar = { x: lm[132].x * canvasElement.width, y: lm[132].y * canvasElement.height };
        const rightEar = { x: lm[361].x * canvasElement.width, y: lm[361].y * canvasElement.height };
        const neck = { x: lm[152].x * canvasElement.width, y: lm[152].y * canvasElement.height };
        const earDist = Math.hypot(rightEar.x - leftEar.x, rightEar.y - leftEar.y);

        if (earringImg && earringImg.complete) {
            let ew = earDist * 0.25;
            let eh = (earringImg.height/earringImg.width) * ew;
            canvasCtx.drawImage(earringImg, leftEar.x - ew/2, leftEar.y, ew, eh);
            canvasCtx.drawImage(earringImg, rightEar.x - ew/2, rightEar.y, ew, eh);
        }
        if (chainImg && chainImg.complete) {
            let nw = earDist * 1.6; // Slightly wider for chains
            let nh = (chainImg.height/chainImg.width) * nw;
            // Position slightly lower than the chin landmark
            canvasCtx.drawImage(chainImg, neck.x - nw/2, neck.y + (earDist*0.5), nw, nh);
        }
    }

    // 2. Draw HAND Jewelry (Rings & Bangles)
    if (latestHandResults && latestHandResults.multiHandLandmarks && latestHandResults.multiHandLandmarks.length > 0) {
        const landmarks = latestHandResults.multiHandLandmarks[0];
        const w = canvasElement.width;
        const h = canvasElement.height;

        // --- RINGS (On Ring Finger) ---
        if (ringImg && ringImg.complete) {
            // Landmark 13 is Ring Finger MCP (Base), 14 is PIP (First joint)
            const mcp = { x: landmarks[13].x * w, y: landmarks[13].y * h };
            const pip = { x: landmarks[14].x * w, y: landmarks[14].y * h };
            
            // Calculate Midpoint
            const midX = (mcp.x + pip.x) / 2;
            const midY = (mcp.y + pip.y) / 2;

            // Calculate Rotation Angle
            const angle = Math.atan2(pip.y - mcp.y, pip.x - mcp.x);
            
            // Calculate Size based on finger segment length
            const dist = Math.hypot(pip.x - mcp.x, pip.y - mcp.y);
            const ringW = dist * 2.5; // Rings usually wider than the finger bone width
            const ringH = (ringImg.height / ringImg.width) * ringW;

            canvasCtx.save();
            canvasCtx.translate(midX, midY);
            canvasCtx.rotate(angle - Math.PI/2); // Adjust rotation
            canvasCtx.drawImage(ringImg, -ringW/2, -ringH/2, ringW, ringH);
            canvasCtx.restore();
        }

        // --- BANGLES (On Wrist) ---
        if (bangleImg && bangleImg.complete) {
            // Landmark 0 is Wrist. Landmark 9 is Middle Finger Base.
            const wrist = { x: landmarks[0].x * w, y: landmarks[0].y * h };
            const middleBase = { x: landmarks[9].x * w, y: landmarks[9].y * h };
            const indexBase = { x: landmarks[5].x * w, y: landmarks[5].y * h };
            const pinkyBase = { x: landmarks[17].x * w, y: landmarks[17].y * h };

            // Calculate Wrist Width (approximated by palm width)
            const palmWidth = Math.hypot(indexBase.x - pinkyBase.x, indexBase.y - pinkyBase.y);
            
            // Rotation based on arm direction
            const armAngle = Math.atan2(middleBase.y - wrist.y, middleBase.x - wrist.x);

            const bangleW = palmWidth * 1.8; // Bangles are wider than the wrist
            const bangleH = (bangleImg.height / bangleImg.width) * bangleW;

            canvasCtx.save();
            canvasCtx.translate(wrist.x, wrist.y);
            // Move bangle slightly "up" the arm (away from hand)
            const offsetX = Math.cos(armAngle) * (palmWidth * 0.3);
            const offsetY = Math.sin(armAngle) * (palmWidth * 0.3);
            canvasCtx.translate(-offsetX, -offsetY);

            canvasCtx.rotate(armAngle - Math.PI/2);
            canvasCtx.drawImage(bangleImg, -bangleW/2, -bangleH/2, bangleW, bangleH);
            canvasCtx.restore();
        }
    }

    canvasCtx.restore();
    requestAnimationFrame(drawCanvas);
}

/* --- UI HELPERS --- */
function flashIndicator(color) {
    if(indicatorDot && indicatorDot.style.display !== 'none') {
        indicatorDot.style.background = color;
        setTimeout(() => { indicatorDot.style.background = "#00ff88"; }, 300);
    }
}

async function startCameraFast() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" } });
        videoElement.srcObject = stream;
        videoElement.onloadeddata = () => { 
            videoElement.play(); 
            loadingStatus.textContent = "Loading AI Models..."; 
            detectLoop(); 
            drawCanvas(); // Start the render loop
        };
    } catch (err) { alert("Camera permission denied."); loadingStatus.textContent = "Camera Error"; }
}

async function detectLoop() {
    if (videoElement.readyState >= 2) {
        // Send data to models, results handled in onResults callbacks
        if (!isProcessingFace) { isProcessingFace = true; await faceMesh.send({image: videoElement}); }
        if (!isProcessingHand) { isProcessingHand = true; await hands.send({image: videoElement}); }
    }
    requestAnimationFrame(detectLoop);
}
window.onload = startCameraFast;

/* --- JEWELRY NAVIGATION --- */
function navigateJewelry(dir) {
  if (!currentType || !PRELOADED_IMAGES[currentType]) return;
  const list = PRELOADED_IMAGES[currentType];
  
  // Determine which image variable to update
  let currentImgObj = null;
  if (currentType === 'earrings') currentImgObj = earringImg;
  else if (currentType === 'chains') currentImgObj = chainImg;
  else if (currentType === 'rings') currentImgObj = ringImg;
  else if (currentType === 'bangles') currentImgObj = bangleImg;

  let idx = list.indexOf(currentImgObj);
  if (idx === -1) idx = 0; 
  let nextIdx = (idx + dir + list.length) % list.length;
  const nextItem = list[nextIdx];

  if (currentType === 'earrings') earringImg = nextItem; 
  else if (currentType === 'chains') chainImg = nextItem;
  else if (currentType === 'rings') ringImg = nextItem;
  else if (currentType === 'bangles') bangleImg = nextItem;
}

async function selectJewelryType(type) {
  currentType = type;
  // Clear other items to focus on current selection (Optional: remove if you want mix-and-match)
  // earringImg = null; chainImg = null; ringImg = null; bangleImg = null;

  await preloadCategory(type); 
  const container = document.getElementById('jewelry-options');
  container.innerHTML = ''; container.style.display = 'flex';
  const files = JEWELRY_ASSETS[type];
  if (!files) return;
  files.forEach((file, i) => {
    const btnImg = new Image(); btnImg.src = file.src; btnImg.crossOrigin = 'anonymous'; btnImg.className = "thumb-btn"; 
    btnImg.onclick = () => {
        const fullImg = PRELOADED_IMAGES[type][i];
        if (type === 'earrings') earringImg = fullImg; 
        else if (type === 'chains') chainImg = fullImg;
        else if (type === 'rings') ringImg = fullImg;
        else if (type === 'bangles') bangleImg = fullImg;
    };
    container.appendChild(btnImg);
  });
}

// Updated filtering logic for new flattened categories
function toggleCategory(cat) {
    // Just select the category directly since we flattened the structure
    selectJewelryType(cat);
}

/* --- AUTO TRY & CAPTURE --- */
async function toggleTryAll() {
  if (!currentType) { alert("Select a category first!"); return; }
  if (autoTryRunning) stopAutoTry(); else startAutoTry();
}
function startAutoTry() {
  autoTryRunning = true; autoSnapshots = []; autoTryIndex = 0;
  const btn = document.getElementById('tryall-btn'); btn.textContent = "STOPPING..."; btn.classList.add('active');
  runAutoStep();
}
function stopAutoTry() {
  autoTryRunning = false; if (autoTryTimeout) clearTimeout(autoTryTimeout);
  const btn = document.getElementById('tryall-btn'); btn.textContent = "Try All"; btn.classList.remove('active');
  if (autoSnapshots.length > 0) showGallery();
}
async function runAutoStep() {
  if (!autoTryRunning) return;
  const assets = PRELOADED_IMAGES[currentType];
  if (!assets || autoTryIndex >= assets.length) { stopAutoTry(); return; }
  
  const targetImg = assets[autoTryIndex];
  if (currentType === 'earrings') earringImg = targetImg; 
  else if (currentType === 'chains') chainImg = targetImg;
  else if (currentType === 'rings') ringImg = targetImg;
  else if (currentType === 'bangles') bangleImg = targetImg;

  autoTryTimeout = setTimeout(() => { captureToGallery(); autoTryIndex++; runAutoStep(); }, 1500); 
}

/* --- CAPTURE LOGIC (Includes Face + Hand items) --- */
function captureToGallery() {
  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = videoElement.videoWidth; tempCanvas.height = videoElement.videoHeight;
  const tempCtx = tempCanvas.getContext('2d');
  
  // Draw Webcam
  tempCtx.translate(tempCanvas.width, 0); tempCtx.scale(-1, 1); tempCtx.drawImage(videoElement, 0, 0);
  tempCtx.setTransform(1, 0, 0, 1, 0, 0); 
  
  // Draw Overlay (Includes Earring, Chain, Ring, Bangle)
  try { tempCtx.drawImage(canvasElement, 0, 0); } catch(e) {}

  let itemName = "Jewels-Ai Look"; let itemFilename = "Jewels-Ai_look.png"; 
  
  // Attempt to find name of current item
  let currentImgObj = null;
  if (currentType === 'earrings') currentImgObj = earringImg;
  else if (currentType === 'chains') currentImgObj = chainImg;
  else if (currentType === 'rings') currentImgObj = ringImg;
  else if (currentType === 'bangles') currentImgObj = bangleImg;

  if (currentType && PRELOADED_IMAGES[currentType] && currentImgObj) {
      const list = PRELOADED_IMAGES[currentType];
      let idx = list.indexOf(currentImgObj);
      if(idx >= 0 && JEWELRY_ASSETS[currentType][idx]) {
          const rawFilename = JEWELRY_ASSETS[currentType][idx].name;
          const nameOnly = rawFilename.replace(/\.[^/.]+$/, "").replace(/[_-]/g, " ");
          itemName = nameOnly.replace(/\b\w/g, l => l.toUpperCase());
          itemFilename = rawFilename.replace(/\.[^/.]+$/, "") + ".png";
      }
  }

  const padding = 20; 
  tempCtx.font = "bold 24px Montserrat, sans-serif"; tempCtx.textAlign = "left"; tempCtx.textBaseline = "bottom";
  tempCtx.fillStyle = "rgba(0,0,0,0.8)"; tempCtx.fillText(itemName, padding + 2, tempCanvas.height - padding + 2);
  tempCtx.fillStyle = "#ffffff"; tempCtx.fillText(itemName, padding, tempCanvas.height - padding);
  if (watermarkImg.complete && watermarkImg.naturalWidth > 0) {
      const wWidth = tempCanvas.width * 0.25; const wHeight = (watermarkImg.height / watermarkImg.width) * wWidth;
      tempCtx.drawImage(watermarkImg, tempCanvas.width - wWidth - padding, tempCanvas.height - wHeight - padding, wWidth, wHeight);
  }
  const dataUrl = tempCanvas.toDataURL('image/png');
  autoSnapshots.push({ url: dataUrl, name: itemFilename });
  const flash = document.getElementById('flash-overlay');
  if(flash) { flash.classList.add('active'); setTimeout(() => flash.classList.remove('active'), 100); }
  return { url: dataUrl, name: itemFilename }; 
}

function takeSnapshot() { const shotData = captureToGallery(); openSinglePreview(shotData); }
function openSinglePreview(shotData) { currentPreviewData = shotData; document.getElementById('preview-image').src = shotData.url; document.getElementById('preview-modal').style.display = 'flex'; }
function closePreview() { document.getElementById('preview-modal').style.display = 'none'; }

/* --- GALLERY HELPERS --- */
function showGallery() {
  const modal = document.getElementById('gallery-modal'); const grid = document.getElementById('gallery-grid');
  if(!modal || !grid) return;
  grid.innerHTML = '';
  autoSnapshots.forEach((item, index) => {
    const wrapper = document.createElement('div'); wrapper.className = "gallery-item-wrapper";
    const img = document.createElement('img'); img.src = item.url; img.className = "gallery-thumb";
    img.onclick = () => openLightbox(index);
    wrapper.appendChild(img); grid.appendChild(wrapper);
  });
  modal.style.display = 'flex';
}
function openLightbox(selectedIndex) {
    const lightbox = document.getElementById('lightbox-overlay');
    document.getElementById('lightbox-image').src = autoSnapshots[selectedIndex].url;
    const strip = document.getElementById('lightbox-thumbs'); strip.innerHTML = '';
    autoSnapshots.forEach((item, idx) => {
        const thumb = document.createElement('img'); thumb.src = item.url; thumb.className = "strip-thumb";
        if(idx === selectedIndex) thumb.classList.add('active');
        thumb.onclick = () => {
            document.getElementById('lightbox-image').src = item.url;
            document.querySelectorAll('.strip-thumb').forEach(t => t.classList.remove('active')); thumb.classList.add('active');
        };
        strip.appendChild(thumb);
    });
    lightbox.style.display = 'flex';
}
function closeLightbox() { document.getElementById('lightbox-overlay').style.display = 'none'; }
function closeGallery() { document.getElementById('gallery-modal').style.display = 'none'; }

/* --- GLOBAL INIT --- */
window.toggleCategory = toggleCategory; window.selectJewelryType = selectJewelryType; window.toggleTryAll = toggleTryAll;
window.closeGallery = closeGallery; window.closeLightbox = closeLightbox; window.takeSnapshot = takeSnapshot;
window.downloadAllAsZip = downloadAllAsZip; window.closePreview = closePreview;
window.downloadSingleSnapshot = downloadSingleSnapshot; window.shareSingleSnapshot = shareSingleSnapshot;
window.confirmWhatsAppDownload = confirmWhatsAppDownload; window.closeWhatsAppModal = closeWhatsAppModal;

document.addEventListener('contextmenu', (e) => e.preventDefault());
document.onkeydown = function(e) { if (e.keyCode === 123) return false; };