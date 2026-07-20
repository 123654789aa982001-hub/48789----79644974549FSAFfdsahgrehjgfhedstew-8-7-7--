// ============================================================================
// ⚙️ إعداد المشروع — لازم تعبي القيمتين دول قبل ما الموقع يشتغل
// هتلاقيهم في لوحة تحكم Supabase: Project Settings → API
// ============================================================================
const SUPABASE_URL = "https://vkqwcosynriyqhldxlkd.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_L9x4E455JCH-9TMaU6QhFw_qognri60";
// ============================================================================

let supabaseClient = null;
let appData = { sac: [], blacklist: [], ban: [], archive: [], warns: [], regularGangs: [], mafiaGangs: [] };
let currentTable = 'regular';
let autoSaveTimeout = null;
let currentSession = null;

const isConfigured = !SUPABASE_URL.startsWith('PASTE_') && !SUPABASE_ANON_KEY.startsWith('PASTE_');

if (isConfigured && window.supabase && typeof window.supabase.createClient === 'function') {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
}

// ---------------------------------------------------------------------------
// دوال الحماية العامة (XSS / روابط غير آمنة)
// ---------------------------------------------------------------------------
function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function isSafeUrl(url) {
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch (e) {
        return false;
    }
}

// ---------------------------------------------------------------------------
// تسجيل الدخول / الخروج (حسابات حقيقية عبر Supabase Auth)
// ---------------------------------------------------------------------------
function handleAuthKeyPress(e) {
    if (e.key === 'Enter') handleLoginClick();
}

function showAuthError(msg) {
    const errorEl = document.getElementById('auth-error-msg');
    if (!errorEl) { alert(msg); return; }
    errorEl.innerText = msg;
    errorEl.style.display = 'block';
}

function clearAuthError() {
    const errorEl = document.getElementById('auth-error-msg');
    if (errorEl) errorEl.style.display = 'none';
}

async function handleLoginClick() {
    if (!supabaseClient) return;
    clearAuthError();

    const email = document.getElementById('email-field').value.trim();
    const password = document.getElementById('password-field').value;
    if (!email || !password) {
        showAuthError('من فضلك أدخل البريد الإلكتروني وكلمة المرور.');
        return;
    }

    const btn = document.getElementById('login-btn');
    const originalText = btn.innerText;
    btn.disabled = true;
    btn.innerText = 'جارِ الدخول...';

    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });

    btn.disabled = false;
    btn.innerText = originalText;

    if (error) {
        showAuthError('بيانات الدخول غير صحيحة، أو الحساب غير موجود.');
    }
    // النجاح بيتعامل معاه تلقائياً عن طريق onAuthStateChange
}

async function handleLogoutClick() {
    if (!confirm('هل تريد تسجيل الخروج؟')) return;
    if (supabaseClient) await supabaseClient.auth.signOut();
}

function showDashboard(session) {
    currentSession = session;
    document.getElementById('auth-gate').style.display = 'none';
    document.getElementById('main-app-wrapper').style.display = 'flex';
    const emailLabel = document.getElementById('current-user-email');
    if (emailLabel) emailLabel.innerText = session.user.email || '';
    initializeDashboardApp();
}

function showLoginScreen() {
    currentSession = null;
    document.getElementById('main-app-wrapper').style.display = 'none';
    document.getElementById('auth-gate').style.display = 'flex';
    const pwField = document.getElementById('password-field');
    if (pwField) pwField.value = '';
}

// ---------------------------------------------------------------------------
// نقطة الدخول
// ---------------------------------------------------------------------------
window.addEventListener('DOMContentLoaded', () => {
    if (!isConfigured || !supabaseClient) {
        document.getElementById('config-gate').style.display = 'flex';
        document.getElementById('auth-gate').style.display = 'none';
        return;
    }

    // يتابع أي تغيير في حالة الدخول (تسجيل دخول / خروج / انتهاء الجلسة)
    supabaseClient.auth.onAuthStateChange((_event, session) => {
        if (session) {
            showDashboard(session);
        } else {
            showLoginScreen();
        }
    });
});

// ---------------------------------------------------------------------------
// تحميل وحفظ البيانات (محمية بـ Row Level Security على مستوى Supabase)
// ---------------------------------------------------------------------------
async function initializeDashboardApp() {
    let dataLoaded = false;

    try {
        const { data, error } = await supabaseClient.from('dashboard_data').select('*').eq('id', 'main_config').single();
        if (data && data.payload) {
            appData = data.payload;
            dataLoaded = true;
        }
    } catch (e) {
        console.log('تعذّر تحميل البيانات من السحابة:', e);
    }

    if (!dataLoaded) {
        appData = { sac: [], blacklist: [], ban: [], archive: [], warns: [], regularGangs: [], mafiaGangs: [] };
        appData.regularGangs = Array(3).fill().map(() => createDefaultRowObject());
        appData.mafiaGangs = Array(3).fill().map(() => createDefaultRowObject());
        await syncData();
        showToast('تم إنشاء بيانات جديدة لأول مرة 🆕');
    } else {
        showToast('تم تحميل البيانات بنجاح ✅');
    }

    appData.sac = appData.sac || [];
    appData.blacklist = appData.blacklist || [];
    appData.ban = appData.ban || [];
    appData.archive = appData.archive || [];
    appData.warns = appData.warns || [];
    appData.regularGangs = appData.regularGangs || [];
    appData.mafiaGangs = appData.mafiaGangs || [];

    renderCurrentTableRows();
    renderAllFileGrids();
}

async function syncData() {
    if (!supabaseClient || !currentSession) return;
    try {
        await supabaseClient.from('dashboard_data').upsert({ id: 'main_config', payload: appData, updated_at: new Date().toISOString() });
    } catch (e) {
        console.log('فشل حفظ البيانات في السحابة:', e);
        showToast('⚠️ فشل الحفظ، تحقق من اتصال الإنترنت');
    }
}

function createDefaultRowObject() {
    return {
        gangName: '', ownerId: '', coOwner: '',
        maxMember: '15', warns: '0', createDay: '',
        renewalDate: '', endDate: '', gov: 'No',
        weekPoints: '', lastWeekPoints: '',
        bandanaColor: 'أحمر غامق', factionId: ''
    };
}

// ---------------------------------------------------------------------------
// التنقل بين الأقسام
// ---------------------------------------------------------------------------
function switchSection(sectionId, element) {
    document.querySelectorAll('.section-content').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.sidebar-menu .menu-item').forEach(el => el.classList.remove('active'));
    const targetSection = document.getElementById(sectionId);
    if (targetSection) targetSection.classList.add('active');
    if (element) element.classList.add('active');
}

function renderAllFileGrids() {
    ['sac', 'blacklist', 'ban', 'archive', 'warns'].forEach(cat => renderFiles(cat));
}

// ---------------------------------------------------------------------------
// جداول العصابات
// ---------------------------------------------------------------------------
function switchTable(type) {
    currentTable = type;
    const tabRegular = document.getElementById('tab-regular');
    const tabMafia = document.getElementById('tab-mafia');
    if (tabRegular) tabRegular.classList.toggle('active', type === 'regular');
    if (tabMafia) tabMafia.classList.toggle('active', type === 'mafia');
    renderCurrentTableRows();
}

function renderCurrentTableRows() {
    const tbody = document.getElementById('table-rows-body');
    if (!tbody) return;
    tbody.innerHTML = '';
    const rows = currentTable === 'regular' ? appData.regularGangs : appData.mafiaGangs;

    rows.forEach((row, index) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><input type="text" placeholder="اسم العصابة" value="${escapeHtml(row.gangName)}" oninput="updateCellData(${index}, 'gangName', this.value)"></td>
            <td><input type="text" placeholder="الأيدي" value="${escapeHtml(row.ownerId)}" oninput="updateCellData(${index}, 'ownerId', this.value)"></td>
            <td><input type="text" placeholder="النائب" value="${escapeHtml(row.coOwner)}" oninput="updateCellData(${index}, 'coOwner', this.value)"></td>
            <td>
                <select onchange="updateCellData(${index}, 'maxMember', this.value)">
                    <option value="15" ${row.maxMember === '15' ? 'selected' : ''}>15</option>
                    <option value="20" ${row.maxMember === '20' ? 'selected' : ''}>20</option>
                    <option value="30" ${row.maxMember === '30' ? 'selected' : ''}>30</option>
                </select>
            </td>
            <td>
                <select onchange="updateCellData(${index}, 'warns', this.value)">
                    <option value="0" ${row.warns === '0' ? 'selected' : ''}>0</option>
                    <option value="1" ${row.warns === '1' ? 'selected' : ''}>1</option>
                    <option value="2" ${row.warns === '2' ? 'selected' : ''}>2</option>
                </select>
            </td>
            <td><input type="text" placeholder="التأسيس" value="${escapeHtml(row.createDay)}" oninput="updateCellData(${index}, 'createDay', this.value)"></td>
            <td><input type="date" value="${escapeHtml(row.renewalDate)}" onchange="updateCellData(${index}, 'renewalDate', this.value)"></td>
            <td><input type="date" value="${escapeHtml(row.endDate)}" onchange="updateCellData(${index}, 'endDate', this.value)"></td>
            <td>
                <select onchange="updateCellData(${index}, 'gov', this.value)">
                    <option value="No" ${row.gov === 'No' ? 'selected' : ''}>No</option>
                    <option value="Yes" ${row.gov === 'Yes' ? 'selected' : ''}>Yes</option>
                </select>
            </td>
            <td><input type="number" value="${escapeHtml(row.weekPoints)}" oninput="updateCellData(${index}, 'weekPoints', this.value)"></td>
            <td><input type="number" value="${escapeHtml(row.lastWeekPoints)}" oninput="updateCellData(${index}, 'lastWeekPoints', this.value)"></td>
            <td>
                <select onchange="updateCellData(${index}, 'bandanaColor', this.value)">
                    <option value="أحمر غامق" ${row.bandanaColor === 'أحمر غامق' ? 'selected' : ''}>أحمر غامق</option>
                    <option value="أزرق غامق" ${row.bandanaColor === 'أزرق غامق' ? 'selected' : ''}>أزرق غامق</option>
                    <option value="أخضر" ${row.bandanaColor === 'أخضر' ? 'selected' : ''}>أخضر</option>
                    <option value="أسود" ${row.bandanaColor === 'أسود' ? 'selected' : ''}>أسود</option>
                </select>
            </td>
            <td><input type="text" placeholder="Faction ID" value="${escapeHtml(row.factionId)}" oninput="updateCellData(${index}, 'factionId', this.value)"></td>
            <td><button class="delete-row-btn" onclick="deleteTableRowClick(${index})">حذف</button></td>
        `;
        tbody.appendChild(tr);
    });
}

function updateCellData(index, field, value) {
    const target = currentTable === 'regular' ? appData.regularGangs : appData.mafiaGangs;
    if (!target[index]) return;
    target[index][field] = value;
    clearTimeout(autoSaveTimeout);
    autoSaveTimeout = setTimeout(() => { syncData(); }, 1200);
}

function addNewRowClick() {
    if (currentTable === 'regular') { appData.regularGangs.push(createDefaultRowObject()); }
    else { appData.mafiaGangs.push(createDefaultRowObject()); }
    renderCurrentTableRows();
}

async function deleteTableRowClick(index) {
    if (!confirm('هل أنت متأكد من حذف هذا الصف؟ لا يمكن التراجع بعد الحذف.')) return;
    if (currentTable === 'regular') { appData.regularGangs.splice(index, 1); }
    else { appData.mafiaGangs.splice(index, 1); }
    renderCurrentTableRows();
    await syncData();
}

async function saveTableDataClick() {
    await syncData();
    showToast('تم حفظ البيانات بنجاح في السحابة! 🚀');
}

// ---------------------------------------------------------------------------
// أدلة الروابط (الصك، البلاك لست، البان، الأرشيف، الورنات)
// ---------------------------------------------------------------------------
async function triggerUniversalUpload(category) {
    const urlInput = prompt('أدخل رابط ويب مباشر للدليل (يجب أن يبدأ بـ http:// أو https://):');
    if (!urlInput || urlInput.trim() === '') return;

    const cleanUrl = urlInput.trim();
    if (!isSafeUrl(cleanUrl)) {
        alert('الرابط غير صالح. يجب أن يبدأ الرابط بـ http:// أو https://');
        return;
    }

    if (!appData[category]) appData[category] = [];
    appData[category].push({ id: Date.now().toString(), name: cleanUrl, linkUrl: cleanUrl });
    await syncData();
    renderFiles(category);
    showToast('تمت إضافة الرابط بنجاح ✅');
}

function renderFiles(cat) {
    const container = document.getElementById(`${cat}-files-container`);
    if (!container) return;
    container.innerHTML = '';
    const list = appData[cat] || [];

    list.forEach(f => {
        const card = document.createElement('div');
        card.className = 'file-card';
        card.innerHTML = `
            <button class="btn-delete-file" onclick="deleteFile('${cat}','${escapeHtml(f.id)}')">❌</button>
            <a href="${escapeHtml(f.linkUrl)}" target="_blank" rel="noopener noreferrer" class="link-btn">🔗 فتح الدليل</a>
            <div class="file-info"><div class="file-name">${escapeHtml(f.name)}</div></div>
        `;
        container.appendChild(card);
    });
}

async function deleteFile(cat, id) {
    if (!confirm('هل أنت متأكد من حذف هذا الرابط؟')) return;
    appData[cat] = appData[cat].filter(f => f.id !== id);
    await syncData();
    renderFiles(cat);
}

// ---------------------------------------------------------------------------
// إشعارات
// ---------------------------------------------------------------------------
function showToast(msg) {
    const toast = document.getElementById('save-toast');
    if (!toast) return;
    const messageEl = document.getElementById('toast-message');
    if (messageEl) messageEl.innerText = msg;
    toast.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => toast.classList.remove('show'), 3000);
}
