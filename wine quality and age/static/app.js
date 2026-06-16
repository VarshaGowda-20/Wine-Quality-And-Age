// Global state
let currentUser = null;
let wineType = 'red';
let datasetMedians = {};
let featureColumns = [
    'fixed_acidity', 'volatile_acidity', 'citric_acid', 'residual_sugar',
    'chlorides', 'free_sulfur_dioxide', 'total_sulfur_dioxide', 'density',
    'pH', 'sulphates', 'alcohol', 'color_intensity'
];

// Current prediction cache for saving batches
let currentPredictionsCache = null;
let currentSommelierCache = null;

// DOM elements
const authView = document.getElementById('auth-view');
const appView = document.getElementById('app-view');
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');
const toRegister = document.getElementById('to-register');
const toLogin = document.getElementById('to-login');
const authError = document.getElementById('auth-error-message');
const authSuccess = document.getElementById('auth-success-message');

const usernameDisplay = document.getElementById('username-display');
const roleBadge = document.getElementById('role-badge');
const btnLogout = document.getElementById('btn-logout');
const btnToggleAdmin = document.getElementById('btn-toggle-admin');
const btnToggleSommelier = document.getElementById('btn-toggle-sommelier');

const sommelierView = document.getElementById('sommelier-view-container');
const adminView = document.getElementById('admin-view-container');

const btnRed = document.getElementById('btn-red');
const btnWhite = document.getElementById('btn-white');
const btnPredict = document.getElementById('btn-predict');
const btnReset = document.getElementById('btn-reset');
const tabs = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');

// Batch Save
const btnSaveBatch = document.getElementById('btn-save-batch');
const batchNameInput = document.getElementById('batch-name-input');
const batchSaveSuccess = document.getElementById('batch-save-success');
const batchHistoryTbody = document.getElementById('batch-history-tbody');
const historySearchInput = document.getElementById('history-search-input');

// Admin Elements
const fileInput = document.getElementById('file-input');
const dropArea = document.getElementById('drop-area');
const btnRetrain = document.getElementById('btn-retrain');
const uploadStatus = document.getElementById('upload-status');
const userAccountsTbody = document.getElementById('user-accounts-tbody');

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    checkSession();
    initAuthToggles();
});

// Authentication Toggles (Login <-> Register)
function initAuthToggles() {
    toRegister.addEventListener('click', (e) => {
        e.preventDefault();
        loginForm.classList.remove('active');
        registerForm.classList.add('active');
        clearAlerts();
    });

    toLogin.addEventListener('click', (e) => {
        e.preventDefault();
        registerForm.classList.remove('active');
        loginForm.classList.add('active');
        clearAlerts();
    });

    loginForm.addEventListener('submit', handleLogin);
    registerForm.addEventListener('submit', handleRegister);
    btnLogout.addEventListener('click', handleLogout);
}

function clearAlerts() {
    authError.classList.add('hidden');
    authSuccess.classList.add('hidden');
}

// Session Check on Load
async function checkSession() {
    try {
        const res = await fetch('/api/auth/me');
        if (res.ok) {
            const data = await res.json();
            if (data.logged_in) {
                setupMainApp(data.user);
                return;
            }
        }
    } catch (e) {
        console.log("No active session");
    }
    showAuthView();
}

function showAuthView() {
    authView.classList.remove('hidden');
    appView.classList.add('hidden');
}

function setupMainApp(user) {
    currentUser = user;
    authView.classList.add('hidden');
    appView.classList.remove('hidden');
    
    usernameDisplay.textContent = user.username;
    
    // Setup role configurations
    if (user.role === 'admin') {
        roleBadge.textContent = 'System Admin';
        roleBadge.style.background = 'linear-gradient(135deg, var(--accent-gold) 0%, #b8860b 100%)';
        roleBadge.style.color = '#121212';
        
        btnToggleAdmin.classList.remove('hidden');
        btnToggleSommelier.classList.add('hidden');
        
        // Setup toggle handlers
        btnToggleAdmin.onclick = () => switchToView('admin');
        btnToggleSommelier.onclick = () => switchToView('sommelier');
        
        initAdminView();
    } else {
        roleBadge.textContent = 'Laboratory Staff';
        roleBadge.style.background = 'rgba(255,255,255,0.06)';
        roleBadge.style.color = 'var(--text-secondary)';
        
        btnToggleAdmin.classList.add('hidden');
        btnToggleSommelier.classList.add('hidden');
        switchToView('sommelier');
    }

    // Initialize Workspace Interactions
    initSommelierWorkspace();
    fetchMetricsAndInit();
    fetchBatchHistory();
}

function switchToView(view) {
    if (view === 'admin') {
        sommelierView.classList.add('hidden');
        adminView.classList.remove('hidden');
        btnToggleAdmin.classList.add('hidden');
        btnToggleSommelier.classList.remove('hidden');
    } else {
        adminView.classList.add('hidden');
        sommelierView.classList.remove('hidden');
        btnToggleSommelier.classList.add('hidden');
        btnToggleAdmin.classList.remove('hidden');
    }
}

// AUTH HANDLERS
async function handleLogin(e) {
    e.preventDefault();
    clearAlerts();
    const username = document.getElementById('login-username').value;
    const password = document.getElementById('login-password').value;

    try {
        const res = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });
        
        const data = await res.json();
        if (res.ok && data.success) {
            setupMainApp(data.user);
        } else {
            authError.textContent = data.error || 'Login failed';
            authError.classList.remove('hidden');
        }
    } catch (err) {
        authError.textContent = 'Server connection error';
        authError.classList.remove('hidden');
    }
}

async function handleRegister(e) {
    e.preventDefault();
    clearAlerts();
    const username = document.getElementById('register-username').value;
    const password = document.getElementById('register-password').value;

    try {
        const res = await fetch('/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });
        
        const data = await res.json();
        if (res.ok && data.success) {
            authSuccess.textContent = data.message;
            authSuccess.classList.remove('hidden');
            setTimeout(() => {
                registerForm.classList.remove('active');
                loginForm.classList.add('active');
                clearAlerts();
            }, 1500);
        } else {
            authError.textContent = data.error || 'Registration failed';
            authError.classList.remove('hidden');
        }
    } catch (err) {
        authError.textContent = 'Server connection error';
        authError.classList.remove('hidden');
    }
}

async function handleLogout() {
    try {
        await fetch('/api/auth/logout', { method: 'POST' });
    } catch (e) {}
    currentUser = null;
    window.location.reload();
}


// SOMMELIER DESK LOGIC
function initSommelierWorkspace() {
    btnRed.onclick = () => setWineType('red');
    btnWhite.onclick = () => setWineType('white');

    featureColumns.forEach(id => {
        const slider = document.getElementById(id);
        if (slider) {
            slider.oninput = (e) => {
                updateSliderLabel(id, e.target.value);
                updateWineGlassVisuals();
                debouncedPredict();
            };
        }
    });

    btnPredict.onclick = runPrediction;
    btnReset.onclick = resetSliders;
    btnSaveBatch.onclick = saveBatchRecord;

    // Tabs inside workspace
    tabs.forEach(tab => {
        tab.onclick = () => {
            tabs.forEach(t => t.classList.remove('active'));
            tabContents.forEach(c => c.classList.remove('active'));
            
            tab.classList.add('active');
            const targetContent = document.getElementById(tab.dataset.tab);
            if (targetContent) {
                targetContent.classList.add('active');
            }
        };
    });

    // History search filter
    historySearchInput.oninput = (e) => {
        filterHistoryTable(e.target.value);
    };
}

function setWineType(type) {
    wineType = type;
    if (type === 'red') {
        btnRed.classList.add('active');
        btnWhite.classList.remove('active');
        document.body.classList.remove('theme-white');
    } else {
        btnWhite.classList.add('active');
        btnRed.classList.remove('active');
        document.body.classList.add('theme-white');
    }
    updateWineGlassVisuals();
    runPrediction();
}

function updateSliderLabel(id, value) {
    const valLabel = document.getElementById(`val-${id}`);
    if (valLabel) {
        const slider = document.getElementById(id);
        const step = slider.getAttribute('step') || '1';
        const decimals = step.includes('.') ? step.split('.')[1].length : 0;
        valLabel.textContent = Number(value).toFixed(decimals);
    }
}

async function fetchMetricsAndInit() {
    try {
        const response = await fetch('/api/metrics');
        if (!response.ok) throw new Error();
        const data = await response.json();
        
        datasetMedians = data.medians;
        renderMetricsTable(data, 'metrics-table-body');
        renderFeatureImportance(data.quality.feature_importance, 'importance-chart-container');
        resetSliders();
    } catch (err) {
        console.error("Failed to load metrics, utilizing fallbacks");
        datasetMedians = {
            fixed_acidity: 7.0, volatile_acidity: 0.3, citric_acid: 0.31,
            residual_sugar: 3.0, chlorides: 0.047, free_sulfur_dioxide: 29.0,
            total_sulfur_dioxide: 118.0, density: 0.9949, pH: 3.21,
            sulphates: 0.51, alcohol: 10.3, color_intensity: 5.1
        };
        resetSliders();
    }
}

function resetSliders() {
    featureColumns.forEach(id => {
        const slider = document.getElementById(id);
        const medianVal = datasetMedians[id.replace('_', ' ')] || datasetMedians[id] || 0;
        if (slider) {
            slider.value = medianVal;
            updateSliderLabel(id, medianVal);
        }
    });
    updateWineGlassVisuals();
    runPrediction();
}

function getFormValues() {
    const values = {};
    featureColumns.forEach(id => {
        const slider = document.getElementById(id);
        if (slider) {
            values[id.replace('_', ' ')] = parseFloat(slider.value);
        }
    });
    return values;
}

let predictTimeout;
function debouncedPredict() {
    clearTimeout(predictTimeout);
    predictTimeout = setTimeout(runPrediction, 350);
}

async function runPrediction() {
    const features = getFormValues();
    btnPredict.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Analyzing...';
    btnPredict.disabled = true;

    try {
        const response = await fetch('/api/predict', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: wineType, features: features })
        });

        if (!response.ok) throw new Error();
        const result = await response.json();
        
        currentPredictionsCache = result.predictions;
        currentSommelierCache = result.sommelier;
        
        updatePredictionsUI(result.predictions);
        updateSommelierUI(result.sommelier);
    } catch (err) {
        console.error(err);
    } finally {
        btnPredict.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles"></i> Analyze & Predict';
        btnPredict.disabled = false;
    }
}

function updatePredictionsUI(preds) {
    const finalAge = preds.age.ensemble;
    const ageBadge = document.getElementById('age-final-badge');
    ageBadge.textContent = finalAge;
    ageBadge.className = 'model-badge ' + finalAge.toLowerCase();

    const rfAgePred = preds.age.random_forest;
    const rfAgeProb = Math.round(preds.age.probabilities.random_forest[rfAgePred] * 100);
    const rfAgeBar = document.getElementById('rf-age-progress');
    rfAgeBar.style.width = rfAgeProb + '%';
    rfAgeBar.className = 'progress-bar ' + (rfAgePred === 'Fresh' ? 'fresh-fill' : 'old-fill');
    document.getElementById('rf-age-text').textContent = `${rfAgePred} (${rfAgeProb}%)`;

    const xgbAgePred = preds.age.xgboost;
    const xgbAgeProb = Math.round(preds.age.probabilities.xgboost[xgbAgePred] * 100);
    const xgbAgeBar = document.getElementById('xgb-age-progress');
    xgbAgeBar.style.width = xgbAgeProb + '%';
    xgbAgeBar.className = 'progress-bar ' + (xgbAgePred === 'Fresh' ? 'fresh-fill' : 'old-fill');
    document.getElementById('xgb-age-text').textContent = `${xgbAgePred} (${xgbAgeProb}%)`;

    const finalQuality = preds.quality.ensemble;
    const qualityBadge = document.getElementById('quality-final-badge');
    qualityBadge.textContent = finalQuality;
    qualityBadge.className = 'model-badge ' + finalQuality.toLowerCase();

    const rfQualityPred = preds.quality.random_forest;
    const rfQualityProb = Math.round(preds.quality.probabilities.random_forest[rfQualityPred] * 100);
    const rfQualityBar = document.getElementById('rf-quality-progress');
    rfQualityBar.style.width = rfQualityProb + '%';
    rfQualityBar.className = 'progress-bar ' + (rfQualityPred === 'Good' ? 'good-fill' : 'bad-fill');
    document.getElementById('rf-quality-text').textContent = `${rfQualityPred} (${rfQualityProb}%)`;

    const xgbQualityPred = preds.quality.xgboost;
    const xgbQualityProb = Math.round(preds.quality.probabilities.xgboost[xgbQualityPred] * 100);
    const xgbQualityBar = document.getElementById('xgb-quality-progress');
    xgbQualityBar.style.width = xgbQualityProb + '%';
    xgbQualityBar.className = 'progress-bar ' + (xgbQualityPred === 'Good' ? 'good-fill' : 'bad-fill');
    document.getElementById('xgb-quality-text').textContent = `${xgbQualityPred} (${xgbQualityProb}%)`;
}

function updateSommelierUI(sommelier) {
    document.getElementById('sommelier-cellaring').textContent = sommelier.cellaring;
    document.getElementById('sommelier-temp').textContent = sommelier.temperature;

    const container = document.getElementById('pairings-container');
    container.innerHTML = '';
    
    sommelier.pairings.forEach(p => {
        const item = document.createElement('div');
        item.className = 'pairing-item';
        let icon = 'fa-utensils';
        if (p.name.includes('Steak') || p.name.includes('Lamb') || p.name.includes('Sliders')) icon = 'fa-drumstick-bite';
        if (p.name.includes('Cheese') || p.name.includes('Brie')) icon = 'fa-cheese';
        if (p.name.includes('Sea Bass') || p.name.includes('Shrimp') || p.name.includes('Tacos')) icon = 'fa-fish';
        if (p.name.includes('Salad')) icon = 'fa-leaf';

        item.innerHTML = `
            <div class="pairing-title"><i class="fa-solid ${icon}"></i> ${p.name}</div>
            <div class="pairing-desc">${p.desc}</div>
        `;
        container.appendChild(item);
    });
}

// BATCH SAVING & WORKSPACE LOADING
async function saveBatchRecord() {
    const name = batchNameInput.value.trim();
    if (!name) {
        alert("Please enter a valid Batch ID or Name.");
        return;
    }

    if (!currentPredictionsCache || !currentSommelierCache) {
        alert("Please run an analysis prediction first.");
        return;
    }

    const features = getFormValues();

    try {
        const res = await fetch('/api/batches', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: name,
                type: wineType,
                features: features,
                predictions: currentPredictionsCache,
                sommelier: currentSommelierCache
            })
        });

        if (res.ok) {
            batchNameInput.value = '';
            batchSaveSuccess.classList.remove('hidden');
            setTimeout(() => batchSaveSuccess.classList.add('hidden'), 3000);
            fetchBatchHistory();
        } else {
            alert("Failed to archive batch.");
        }
    } catch (e) {
        console.error(e);
    }
}

async function fetchBatchHistory() {
    try {
        const res = await fetch('/api/batches');
        if (!res.ok) return;
        const batches = await res.json();
        
        renderBatchHistoryTable(batches);
    } catch (e) {
        console.error("History fetch error:", e);
    }
}

function renderBatchHistoryTable(batches) {
    batchHistoryTbody.innerHTML = '';
    
    if (batches.length === 0) {
        batchHistoryTbody.innerHTML = '<tr><td colspan="6" style="text-align:center;">No batches saved yet.</td></tr>';
        return;
    }

    batches.forEach(b => {
        const row = document.createElement('tr');
        row.className = 'batch-history-row';
        row.dataset.search = `${b.name.toLowerCase()} ${b.operator_name.toLowerCase()} ${b.type.toLowerCase()}`;
        
        row.innerHTML = `
            <td><strong>${b.name}</strong><br><span style="font-size:0.7rem; color:var(--text-muted);">${b.timestamp}</span></td>
            <td><span class="badge">${b.type.toUpperCase()}</span></td>
            <td><span class="badge ${b.predictions.quality.ensemble.toLowerCase()}">${b.predictions.quality.ensemble}</span></td>
            <td><span class="badge ${b.predictions.age.ensemble.toLowerCase()}">${b.predictions.age.ensemble}</span></td>
            <td>${b.operator_name}</td>
            <td>
                <button class="btn-action-icon load" title="Load parameters to sliders" onclick="loadBatchToWorkspace('${encodeURIComponent(JSON.stringify(b))}')">
                    <i class="fa-solid fa-folder-open"></i>
                </button>
                <button class="btn-action-icon print" title="Print Analysis Certificate" onclick="printWineCertificate('${encodeURIComponent(JSON.stringify(b))}')">
                    <i class="fa-solid fa-print"></i>
                </button>
            </td>
        `;
        batchHistoryTbody.appendChild(row);
    });
}

function filterHistoryTable(query) {
    const q = query.toLowerCase().trim();
    const rows = batchHistoryTbody.querySelectorAll('.batch-history-row');
    rows.forEach(row => {
        if (row.dataset.search.includes(q)) {
            row.classList.remove('hidden');
        } else {
            row.classList.add('hidden');
        }
    });
}

window.loadBatchToWorkspace = function(encodedBatch) {
    const b = JSON.parse(decodeURIComponent(encodedBatch));
    setWineType(b.type);
    
    featureColumns.forEach(id => {
        const slider = document.getElementById(id);
        const val = b.features[id.replace('_', ' ')] || b.features[id] || 0;
        if (slider) {
            slider.value = val;
            updateSliderLabel(id, val);
        }
    });
    
    updateWineGlassVisuals();
    runPrediction();
    
    // Switch to predictions tab
    document.querySelector('[data-tab="predictions-tab"]').click();
    alert(`Loaded batch parameters for "${b.name}" into workspace.`);
};


// WINE GLASS RENDERING (SVG & LEGS)
function updateWineGlassVisuals() {
    const intensity = parseFloat(document.getElementById('color_intensity').value);
    const alcohol = parseFloat(document.getElementById('alcohol').value);
    
    let lightColor, darkColor, shadeLabel;
    const intensityMax = 12.7;
    const intensityMid = 5.0;
    
    if (wineType === 'red') {
        if (intensity < intensityMid) {
            const factor = intensity / intensityMid;
            lightColor = interpolateColor('#ea8595', '#bf0a30', factor);
            darkColor = interpolateColor('#a53549', '#7a0519', factor);
            shadeLabel = 'Rosé / Light Red';
        } else {
            const factor = Math.min((intensity - intensityMid) / (intensityMax - intensityMid), 1.0);
            lightColor = interpolateColor('#bf0a30', '#4a0404', factor);
            darkColor = interpolateColor('#7a0519', '#1d0000', factor);
            shadeLabel = intensity > 8.5 ? 'Deep Burgundy' : 'Ruby Red';
        }
    } else {
        if (intensity < intensityMid) {
            const factor = intensity / intensityMid;
            lightColor = interpolateColor('#faf9ee', '#dfb15b', factor);
            darkColor = interpolateColor('#f1eccd', '#b08b3c', factor);
            shadeLabel = 'Pale Straw';
        } else {
            const factor = Math.min((intensity - intensityMid) / (intensityMax - intensityMid), 1.0);
            lightColor = interpolateColor('#dfb15b', '#a5680c', factor);
            darkColor = interpolateColor('#b08b3c', '#613c02', factor);
            shadeLabel = intensity > 8.5 ? 'Dark Amber' : 'Golden Yellow';
        }
    }

    document.getElementById('grad-color-light').setAttribute('stop-color', lightColor);
    document.getElementById('grad-color-dark').setAttribute('stop-color', darkColor);
    document.getElementById('wine-surface').setAttribute('fill', lightColor);
    document.getElementById('color-label').textContent = shadeLabel;

    updateWineLegs(alcohol);
}

function updateWineLegs(alcohol) {
    const legsGroup = document.getElementById('wine-legs-group');
    legsGroup.innerHTML = '';
    
    const legCount = Math.max(0, Math.min(6, Math.round(alcohol - 8.5)));
    
    let viscosityText = 'Very Low';
    if (alcohol >= 13) viscosityText = 'High (Heavy Legs)';
    else if (alcohol >= 11.5) viscosityText = 'Moderate-High';
    else if (alcohol >= 10) viscosityText = 'Moderate';
    else if (alcohol >= 9) viscosityText = 'Low';
    
    document.getElementById('viscosity-label').textContent = viscosityText;
    
    if (legCount === 0) return;

    const startY = 110;
    const endY = 150;
    
    const xPositions = [];
    const step = 64 / (legCount + 1);
    for (let i = 1; i <= legCount; i++) {
        xPositions.push(68 + (i * step));
    }

    xPositions.forEach((x, index) => {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        const d = `M ${x},${startY} Q ${x + (x < 100 ? 2 : -2)},${startY + 15} ${x},${endY}`;
        
        path.setAttribute('d', d);
        path.setAttribute('class', 'leg-drip');
        
        const duration = (8 - (alcohol * 0.3)).toFixed(1);
        const delay = (index * 0.8).toFixed(1);
        
        path.style.animationDuration = `${duration}s`;
        path.style.animationDelay = `${delay}s`;
        
        legsGroup.appendChild(path);
    });
}

function interpolateColor(color1, color2, factor) {
    if (factor < 0) factor = 0;
    if (factor > 1) factor = 1;
    
    const rgb1 = color1.slice(1).match(/.{2}/g).map(hex => parseInt(hex, 16));
    const rgb2 = color2.slice(1).match(/.{2}/g).map(hex => parseInt(hex, 16));
    
    const rgb = rgb1.map((val, i) => Math.round(val + factor * (rgb2[i] - val)));
    
    return '#' + rgb.map(val => {
        const hex = val.toString(16);
        return hex.length === 1 ? '0' + hex : hex;
    }).join('');
}


// PRINT CERTIFICATE BUILDER
window.printWineCertificate = function(encodedBatch) {
    const b = JSON.parse(decodeURIComponent(encodedBatch));
    const certContainer = document.getElementById('printable-certificate');
    
    // Format parameters table rows
    let paramRowsHtml = '';
    featureColumns.forEach(key => {
        const val = b.features[key.replace('_', ' ')] || b.features[key] || 0;
        const refVal = datasetMedians[key.replace('_', ' ')] || datasetMedians[key] || 0;
        
        let unit = 'g/dm³';
        if (key.includes('dioxide')) unit = 'mg/dm³';
        if (key === 'density') unit = 'g/cm³';
        if (key === 'pH') unit = 'scale';
        if (key === 'alcohol') unit = '% vol';
        if (key === 'color_intensity') unit = 'abs';

        const label = key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        paramRowsHtml += `
            <tr>
                <td><strong>${label}</strong></td>
                <td>${Number(val).toFixed(key === 'density' ? 4 : 2)} ${unit}</td>
                <td>${Number(refVal).toFixed(key === 'density' ? 4 : 2)} ${unit}</td>
            </tr>
        `;
    });

    // Format food pairings list
    let pairingsHtml = '';
    b.sommelier.pairings.forEach(p => {
        pairingsHtml += `
            <div class="cert-pair-item"><strong>${p.name}</strong> - ${p.desc}</div>
        `;
    });

    certContainer.innerHTML = `
        <div class="cert-header">
            <div class="cert-logo">VINOINTELLECT</div>
            <div class="cert-sub">Analytical Quality Assurance Pass</div>
        </div>
        
        <div class="cert-title">CERTIFICATE OF WINE PROFILE</div>
        
        <div class="cert-meta-grid">
            <div>
                <div class="cert-meta-item">Batch Reference: <strong>${b.name}</strong></div>
                <div class="cert-meta-item">Wine Category: <strong>${b.type.toUpperCase()} WINE</strong></div>
                <div class="cert-meta-item">Timestamp: <strong>${b.timestamp}</strong></div>
            </div>
            <div>
                <div class="cert-meta-item">Analyzing Operator: <strong>${b.operator_name}</strong></div>
                <div class="cert-meta-item">Quality Prediction: <strong>${b.predictions.quality.ensemble.toUpperCase()}</strong></div>
                <div class="cert-meta-item">Age Profile: <strong>${b.predictions.age.ensemble.toUpperCase()}</strong></div>
            </div>
        </div>
        
        <div class="cert-table-title">Laboratory Analytics</div>
        <table class="cert-table">
            <thead>
                <tr>
                    <th>Chemical Parameter</th>
                    <th>Measured Value</th>
                    <th>Standard Reference (Median)</th>
                </tr>
            </thead>
            <tbody>
                ${paramRowsHtml}
            </tbody>
        </table>
        
        <div class="cert-sommelier-box">
            <h4>Sommelier Audit Suggestions</h4>
            <p><strong>Cellaring Recommendation:</strong> ${b.sommelier.cellaring}</p>
            <p><strong>Optimal Serving Temperature:</strong> ${b.sommelier.temperature}</p>
            <div style="margin-top: 1rem;">
                <h5 style="font-family:'Cinzel',serif; font-size:0.85rem; color:#722F37; margin-bottom:0.25rem;">Recommended Culinary Matches</h5>
                <div class="cert-pairings">
                    ${pairingsHtml}
                </div>
            </div>
        </div>
        
        <div class="cert-footer">
            <div class="cert-sig">
                <div class="sig-line">Laboratory Analyst Signature</div>
            </div>
            <div class="cert-sig">
                <div class="sig-line">Quality Assurance Manager Signature</div>
            </div>
        </div>
    `;

    // Trigger Print
    window.print();
};


// ADMIN PORTAL LOGIC
function initAdminView() {
    // Drop area handlers
    ['dragenter', 'dragover'].forEach(eventName => {
        dropArea.addEventListener(eventName, (e) => {
            e.preventDefault();
            dropArea.classList.add('dragover');
        }, false);
    });

    ['dragleave', 'drop'].forEach(eventName => {
        dropArea.addEventListener(eventName, (e) => {
            e.preventDefault();
            dropArea.classList.remove('dragover');
        }, false);
    });

    dropArea.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        const files = dt.files;
        if (files.length > 0) {
            handleCSVUpload(files[0]);
        }
    }, false);

    dropArea.addEventListener('click', () => fileInput.click());
    fileInput.onchange = (e) => {
        if (e.target.files.length > 0) {
            handleCSVUpload(e.target.files[0]);
        }
    };

    btnRetrain.onclick = triggerModelRetraining;
}

async function handleCSVUpload(file) {
    if (!file.name.endsWith('.csv')) {
        showUploadStatus('File must be in CSV format.', 'error');
        return;
    }

    showUploadStatus('Uploading dataset...', 'info');

    const formData = new FormData();
    formData.append('file', file);

    try {
        const res = await fetch('/api/admin/upload-dataset', {
            method: 'POST',
            body: formData
        });
        
        const data = await res.json();
        if (res.ok && data.success) {
            showUploadStatus(`File successfully staged! Records count: <strong>${data.info.records_count}</strong>. Ready to retrain.`, 'success');
            // Update stats
            document.getElementById('admin-stat-dataset').textContent = 'Custom Upload';
            document.getElementById('admin-stat-rows').textContent = `${data.info.records_count} records`;
        } else {
            showUploadStatus(data.error || 'Failed to stage CSV.', 'error');
        }
    } catch (err) {
        showUploadStatus('Server error during staging.', 'error');
    }
}

function showUploadStatus(msg, type) {
    uploadStatus.innerHTML = msg;
    uploadStatus.className = `upload-status-info ${type}`;
    uploadStatus.classList.remove('hidden');
}

async function triggerModelRetraining() {
    btnRetrain.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Training Models (Background Thread)...';
    btnRetrain.disabled = true;

    try {
        const res = await fetch('/api/admin/retrain', { method: 'POST' });
        const data = await res.json();
        
        if (res.ok && data.success) {
            alert(data.message);
            // Refresh stats and metrics charts in Admin portal
            datasetMedians = data.metrics.medians;
            renderMetricsTable(data.metrics, 'admin-metrics-tbody');
            renderFeatureImportance(data.metrics.quality.feature_importance, 'admin-importance-chart');
            
            // Reload user workspace parameters
            renderMetricsTable(data.metrics, 'metrics-table-body');
            renderFeatureImportance(data.metrics.quality.feature_importance, 'importance-chart-container');
            resetSliders();
            
            // Update stats
            document.getElementById('admin-stat-dataset').textContent = data.metrics.dataset_info.source_file.split('\\').pop();
            document.getElementById('admin-stat-rows').textContent = `${data.metrics.dataset_info.records_count} records`;
        } else {
            alert(data.error || 'Retraining failed.');
        }
    } catch (e) {
        alert('Server communication error during retraining.');
    } finally {
        btnRetrain.innerHTML = '<i class="fa-solid fa-sync"></i> Re-Train & Deploy Models';
        btnRetrain.disabled = false;
    }
}

// Fetch Admin Specific Information (Users table & System metrics)
async function initAdminViewData() {
    // 1. Fetch system metrics
    try {
        const res = await fetch('/api/metrics');
        if (res.ok) {
            const data = await res.json();
            renderMetricsTable(data, 'admin-metrics-tbody');
            renderFeatureImportance(data.quality.feature_importance, 'admin-importance-chart');
            
            document.getElementById('admin-stat-dataset').textContent = data.dataset_info.source_file.split('\\').pop().split('/').pop();
            document.getElementById('admin-stat-rows').textContent = `${data.dataset_info.records_count} records`;
        }
    } catch (e) {}

    // 2. Fetch Users lists
    try {
        const res = await fetch('/api/admin/users');
        if (res.ok) {
            const users = await res.json();
            renderUsersAccountsTable(users);
            document.getElementById('admin-stat-users').textContent = `${users.length} Users`;
        }
    } catch (e) {}

    // 3. Fetch batches log count
    try {
        const res = await fetch('/api/batches');
        if (res.ok) {
            const batches = await res.json();
            document.getElementById('admin-stat-batches').textContent = `${batches.length} Batches`;
        }
    } catch (e) {}
}

// Render Users Accounts Table
function renderUsersAccountsTable(users) {
    userAccountsTbody.innerHTML = '';
    
    users.forEach(u => {
        const row = document.createElement('tr');
        
        // Disable editing role of current session admin in table to prevent locking out
        const isDisabled = u.id === currentUser.id ? 'disabled' : '';
        const roleOptions = `
            <select class="select-role" ${isDisabled} onchange="updateUserRole('${u.id}', this.value)">
                <option value="user" ${u.role === 'user' ? 'selected' : ''}>User (Staff)</option>
                <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin (Manager)</option>
            </select>
        `;
        
        row.innerHTML = `
            <td><strong>${u.username}</strong> ${u.id === currentUser.id ? '<span style="font-size:0.65rem; color:var(--accent-gold); font-weight:600;">(You)</span>' : ''}</td>
            <td><span class="badge">${u.role.toUpperCase()}</span></td>
            <td>${roleOptions}</td>
        `;
        userAccountsTbody.appendChild(row);
    });
}

// Call API to update role
window.updateUserRole = async function(userId, newRole) {
    try {
        const res = await fetch('/api/admin/users/role', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: userId, role: newRole })
        });
        
        const data = await res.json();
        if (res.ok && data.success) {
            alert(data.message);
            // Refresh admin lists
            initAdminViewData();
        } else {
            alert(data.error || "Failed to update role.");
            initAdminViewData(); // revert UI select state
        }
    } catch (e) {
        alert("Server error during role transition.");
        initAdminViewData();
    }
};

// Hook Admin Initialization on tab toggling
btnToggleAdmin.addEventListener('click', () => {
    initAdminViewData();
});


// SHARED RENDER HELPERS

// Render model performance metrics table into a given tbody element
function renderMetricsTable(data, tbodyId) {
    const tbody = document.getElementById(tbodyId);
    if (!tbody) return;
    tbody.innerHTML = '';

    const models = [
        { name: 'Random Forest', obj: data.age.random_forest, target: 'Age' },
        { name: 'XGBoost', obj: data.age.xgboost, target: 'Age' },
        { name: 'Random Forest', obj: data.quality.random_forest, target: 'Quality' },
        { name: 'XGBoost', obj: data.quality.xgboost, target: 'Quality' }
    ];

    models.forEach(m => {
        const stats = m.obj['macro avg'] || { precision: 0, recall: 0, 'f1-score': 0 };
        const row = document.createElement('tr');
        row.innerHTML = `
            <td><strong>${m.name}</strong></td>
            <td><span class="badge">${m.target}</span></td>
            <td>${(stats.precision * 100).toFixed(1)}%</td>
            <td>${(stats.recall * 100).toFixed(1)}%</td>
            <td><strong>${(stats['f1-score'] * 100).toFixed(1)}%</strong></td>
        `;
        tbody.appendChild(row);
    });
}

// Render dynamic feature importance horizontal bar chart into a container
function renderFeatureImportance(importanceObj, containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = '';

    const sortedFeatures = Object.entries(importanceObj)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8);

    if (sortedFeatures.length === 0) return;

    const maxImportance = sortedFeatures[0][1];

    sortedFeatures.forEach(([feature, val]) => {
        const formattedLabel = feature.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        const widthPct = ((val / maxImportance) * 100).toFixed(1);

        const row = document.createElement('div');
        row.className = 'chart-row';
        row.innerHTML = `
            <div class="chart-label" title="${formattedLabel}">${formattedLabel}</div>
            <div class="chart-bar-container">
                <div class="chart-bar" style="width: ${widthPct}%"></div>
            </div>
            <div class="chart-value">${(val * 100).toFixed(1)}%</div>
        `;
        container.appendChild(row);
    });
}
