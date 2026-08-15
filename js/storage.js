(function (SF) {
    'use strict';
    const { state } = SF.utils;

    const DB_NAME = 'StudyFlowDB';
    const DB_VERSION = 8;

    // --- Helper to normalize item metadata ---
    function normalizeItem(item) {
        if (!item) return item;
        const now = new Date().toISOString();
        return {
            id: item.id,
            name: item.name || 'Untitled Lesson',
            content: item.content || '',
            type: item.type || 'file', // 'file' | 'folder'
            parentId: item.parentId !== undefined ? item.parentId : 'root',
            classLevel: item.classLevel || 'General',
            subject: item.subject || 'General Studies',
            chapter: item.chapter || '',
            topic: item.topic || '',
            tags: Array.isArray(item.tags) ? item.tags : [],
            isFavorite: Boolean(item.isFavorite),
            createdAt: item.createdAt || now,
            updatedAt: item.updatedAt || now,
            lastAccessedAt: item.lastAccessedAt || now,
            readingProgress: typeof item.readingProgress === 'number' ? item.readingProgress : 0,
            whiteboard: item.whiteboard || null,
            learningLevel: item.learningLevel || 'class6',
            sourceDocumentId: item.sourceDocumentId || null
        };
    }

    // --- Database Initialization (v8) ---
    function openDatabase() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(DB_NAME, DB_VERSION);
            request.onupgradeneeded = (e) => {
                const db = e.target.result;
                let itemsStore;
                if (!db.objectStoreNames.contains('items')) {
                    itemsStore = db.createObjectStore('items', { keyPath: 'id', autoIncrement: true });
                } else {
                    itemsStore = e.target.transaction.objectStore('items');
                }

                // Ensure indexes
                if (!itemsStore.indexNames.contains('parentId')) {
                    itemsStore.createIndex('parentId', 'parentId', { unique: false });
                }
                if (!itemsStore.indexNames.contains('classLevel')) {
                    itemsStore.createIndex('classLevel', 'classLevel', { unique: false });
                }
                if (!itemsStore.indexNames.contains('subject')) {
                    itemsStore.createIndex('subject', 'subject', { unique: false });
                }
                if (!itemsStore.indexNames.contains('isFavorite')) {
                    itemsStore.createIndex('isFavorite', 'isFavorite', { unique: false });
                }
                if (!itemsStore.indexNames.contains('lastAccessedAt')) {
                    itemsStore.createIndex('lastAccessedAt', 'lastAccessedAt', { unique: false });
                }

                if (!db.objectStoreNames.contains('settings')) {
                    db.createObjectStore('settings');
                }
            };
            request.onsuccess = async (e) => {
                const db = e.target.result;
                // Seed a fresh library before the application performs its first render.
                try {
                    const tx = db.transaction(['items'], 'readonly');
                    const store = tx.objectStore('items');
                    const countReq = store.count();
                    const itemCount = await new Promise((resolve, reject) => {
                        countReq.onsuccess = () => resolve(countReq.result);
                        countReq.onerror = () => reject(countReq.error);
                    });
                    if (itemCount === 0) await seedDemoLessonsDirect(db);
                } catch (err) {
                    console.warn('Auto-seed check skipped:', err);
                }
                resolve(db);
            };
            request.onerror = (e) => reject(e.target.error);
        });
    }

    // --- Items store (documents & folders) ---
    function getItemsByParent(parentId) {
        return new Promise((resolve, reject) => {
            const transaction = state.db.transaction(['items'], 'readonly');
            const store = transaction.objectStore('items');
            const index = store.index('parentId');
            const request = index.getAll(parentId);
            request.onsuccess = () => {
                const results = (request.result || []).map(normalizeItem);
                resolve(results);
            };
            request.onerror = () => reject(request.error);
        });
    }

    function addItem(item) {
        return new Promise((resolve, reject) => {
            const normalized = normalizeItem(item);
            // remove undefined id if present so autoIncrement triggers
            if (normalized.id === undefined || normalized.id === null) {
                delete normalized.id;
            }
            const tx = state.db.transaction(['items'], 'readwrite');
            const req = tx.objectStore('items').add(normalized);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    function deleteItemById(id) {
        return new Promise((resolve, reject) => {
            const numericId = parseInt(id, 10);
            const transaction = state.db.transaction(['items'], 'readwrite');
            transaction.objectStore('items').delete(numericId);
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);
        });
    }

    function getDocumentById(id) {
        return new Promise((resolve) => {
            if (!id || id === 'null') return resolve(null);
            const numericId = parseInt(id, 10);
            try {
                const tx = state.db.transaction(['items'], 'readonly');
                const store = tx.objectStore('items');
                const req = store.get(isNaN(numericId) ? id : numericId);
                req.onsuccess = () => {
                    if (req.result) {
                        resolve(normalizeItem(req.result));
                    } else if (!isNaN(numericId)) {
                        const strReq = store.get(String(id));
                        strReq.onsuccess = () => resolve(strReq.result ? normalizeItem(strReq.result) : null);
                        strReq.onerror = () => resolve(null);
                    } else {
                        resolve(null);
                    }
                };
                req.onerror = () => resolve(null);
            } catch (e) {
                resolve(null);
            }
        });
    }

    function putDocument(doc) {
        return new Promise((resolve, reject) => {
            const normalized = normalizeItem(doc);
            normalized.updatedAt = new Date().toISOString();
            const transaction = state.db.transaction(['items'], 'readwrite');
            const req = transaction.objectStore('items').put(normalized);
            req.onsuccess = (e) => resolve(e.target.result);
            req.onerror = () => reject(req.error);
        });
    }

    function getAllItems() {
        return new Promise((resolve, reject) => {
            const tx = state.db.transaction(['items'], 'readonly');
            const req = tx.objectStore('items').getAll();
            req.onsuccess = () => {
                const list = (req.result || []).map(normalizeItem);
                resolve(list);
            };
            req.onerror = () => reject(req.error);
        });
    }

    function replaceAllItems(newItems) {
        return new Promise((resolve, reject) => {
            const tx = state.db.transaction(['items'], 'readwrite');
            const store = tx.objectStore('items');
            store.clear().onsuccess = () => {
                let count = 0;
                if (!newItems || !newItems.length) return resolve();
                newItems.forEach(item => {
                    const normalized = normalizeItem(item);
                    store.put(normalized).onsuccess = () => {
                        count++;
                        if (count === newItems.length) resolve();
                    };
                });
            };
            tx.onerror = () => reject(tx.error);
        });
    }

    // --- Enhanced Queries for Organization ---
    async function toggleFavorite(id) {
        const item = await getDocumentById(id);
        if (!item) return false;
        item.isFavorite = !item.isFavorite;
        item.updatedAt = new Date().toISOString();
        await putDocument(item);
        return item.isFavorite;
    }

    async function recordLastAccessed(id) {
        if (!id) return;
        const item = await getDocumentById(id);
        if (item) {
            item.lastAccessedAt = new Date().toISOString();
            await putDocument(item);
        }
    }

    async function updateDocMetadata(id, meta) {
        const item = await getDocumentById(id);
        if (!item) return null;
        if (meta.name !== undefined) item.name = meta.name;
        if (meta.classLevel !== undefined) item.classLevel = meta.classLevel;
        if (meta.subject !== undefined) item.subject = meta.subject;
        if (meta.chapter !== undefined) item.chapter = meta.chapter;
        if (meta.topic !== undefined) item.topic = meta.topic;
        if (meta.tags !== undefined) item.tags = meta.tags;
        if (meta.isFavorite !== undefined) item.isFavorite = Boolean(meta.isFavorite);
        item.updatedAt = new Date().toISOString();
        await putDocument(item);
        return item;
    }

    // --- Settings store (fs_handle, custom_bg, branding, etc.) ---
    function getSettingValue(key) {
        return new Promise((resolve, reject) => {
            try {
                if (!state.db) return resolve(null);
                const tx = state.db.transaction(['settings'], 'readonly');
                const req = tx.objectStore('settings').get(key);
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error);
            } catch (e) { resolve(null); }
        });
    }

    function setSettingValue(key, value) {
        return new Promise((resolve, reject) => {
            try {
                if (!state.db) return resolve();
                const transaction = state.db.transaction(['settings'], 'readwrite');
                transaction.objectStore('settings').put(value, key);
                transaction.oncomplete = () => resolve();
                transaction.onerror = () => reject(transaction.error);
            } catch (e) { resolve(); }
        });
    }

    // --- Teacher & Institution Branding ---
    const DEFAULT_BRANDING = {
        teacherName: 'Prof. Alex Morgan',
        schoolName: 'Apex International Academy',
        titleRole: 'Senior STEM & Science Faculty',
        academicYear: 'Academic Session 2026–2027',
        logoUrl: '',
        tagline: 'Empowering curious minds through structured learning',
        accentColor: '#3b82f6'
    };

    let cachedBrandingProfile = null;

    async function initBrandingProfile() {
        try {
            const stored = await getSettingValue('branding_profile');
            if (stored && typeof stored === 'object') {
                cachedBrandingProfile = { ...DEFAULT_BRANDING, ...stored };
                try {
                    localStorage.setItem('studyflow_branding_profile', JSON.stringify(cachedBrandingProfile));
                } catch (e) {}
                return cachedBrandingProfile;
            }
        } catch (e) {}

        try {
            const saved = localStorage.getItem('studyflow_branding_profile');
            if (saved) {
                cachedBrandingProfile = { ...DEFAULT_BRANDING, ...JSON.parse(saved) };
                return cachedBrandingProfile;
            }
        } catch (e) {}

        cachedBrandingProfile = { ...DEFAULT_BRANDING };
        return cachedBrandingProfile;
    }

    function getBrandingProfile() {
        if (cachedBrandingProfile) return cachedBrandingProfile;
        try {
            const saved = localStorage.getItem('studyflow_branding_profile');
            return saved ? { ...DEFAULT_BRANDING, ...JSON.parse(saved) } : DEFAULT_BRANDING;
        } catch (e) {
            return DEFAULT_BRANDING;
        }
    }

    async function setBrandingProfile(profile) {
        const merged = { ...DEFAULT_BRANDING, ...profile };
        cachedBrandingProfile = merged;
        try {
            localStorage.setItem('studyflow_branding_profile', JSON.stringify(merged));
        } catch (e) {}
        try {
            await setSettingValue('branding_profile', merged);
        } catch (e) {}
        return merged;
    }

    function parseLocalJson(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch (e) {
            return fallback;
        }
    }

    // --- Highlights (per document, localStorage) ---
    function getHighlights(docId) {
        const highlights = parseLocalJson(`hl_${docId}`, []);
        return Array.isArray(highlights) ? highlights : [];
    }

    function setHighlights(docId, list) {
        localStorage.setItem(`hl_${docId}`, JSON.stringify(list));
    }

    // --- Reading Progress ---
    function getDocProgress(docId) {
        const saved = localStorage.getItem(`prog_${docId}`);
        return saved ? parseFloat(saved) : 0;
    }

    function setDocProgress(docId, scrollPos) {
        if (!docId) return;
        localStorage.setItem(`prog_${docId}`, String(scrollPos));
    }

    // --- Session persistence (localStorage) ---
    function saveSessionState(screen, docId, folderId, folderPath) {
        localStorage.setItem('studyflow_active_screen', screen);
        localStorage.setItem('studyflow_current_doc_id', docId);
        localStorage.setItem('studyflow_current_folder', folderId);
        localStorage.setItem('studyflow_folder_path', JSON.stringify(folderPath));
    }

    function loadSessionState() {
        const savedFolderRaw = localStorage.getItem('studyflow_current_folder');
        const parsedFolder = savedFolderRaw && savedFolderRaw !== 'root' ? parseInt(savedFolderRaw, 10) : undefined;
        const folder = savedFolderRaw === 'root' ? 'root' : (Number.isNaN(parsedFolder) ? undefined : parsedFolder);
        const savedPath = parseLocalJson('studyflow_folder_path', undefined);
        const path = Array.isArray(savedPath) ? savedPath : undefined;
        const docId = localStorage.getItem('studyflow_current_doc_id');
        const savedScreen = localStorage.getItem('studyflow_active_screen');
        const screen = ['library', 'editor', 'reading'].includes(savedScreen) ? savedScreen : 'library';
        return { folder, path, docId, screen };
    }

    // --- Global appearance/tool settings (localStorage) ---
    function getGlobalSettings() {
        const settings = parseLocalJson('studyflow_final_settings', {});
        return settings && typeof settings === 'object' && !Array.isArray(settings) ? settings : {};
    }

    function setGlobalSettings(settings) {
        localStorage.setItem('studyflow_final_settings', JSON.stringify(settings));
    }

    // --- Rich Starter / Demo Lessons Seeding ---
    const DEMO_LESSONS = [
        {
            name: 'Cell Structure, Organelles & Division',
            classLevel: 'Class 9',
            subject: 'Biology / Science',
            chapter: 'Chapter 5: The Fundamental Unit of Life',
            topic: 'Cell Organelles, Plasma Membrane & Mitosis',
            tags: ['Biology', 'Cells', 'NCERT', 'Class 9', 'Organelles'],
            isFavorite: true,
            type: 'file',
            parentId: 'root',
            content: `[H] The Fundamental Unit of Life — Cell Organelles

[T] A cell is the structural and functional unit of all known living organisms. It is the smallest unit of life that can replicate independently, often called the "building block of life".

[H] Key Cell Components & Organelles

[T] Every eukaryotic cell contains membrane-bound organelles performing specialized functions to maintain life processes.

[[TABLE]]
Organelle\tPrimary Function\tStructure Characteristics
Plasma Membrane\tSelective permeability & boundary control\tPhospholipid bilayer with embedded proteins
Mitochondria\tATP cellular energy synthesis ("Powerhouse")\tDouble membrane with folded cristae
Endoplasmic Reticulum (RER/SER)\tProtein & lipid synthesis\tInterconnected network of tubules and cisternae
Golgi Apparatus\tPackaging and secretion of macromolecules\tParallel flattened membrane sacs (cisternae)
Lysosomes\tDigestive enzyme containment ("Suicide bags")\tHydrolytic enzyme filled spherical vesicles
Nucleus\tGenetic instruction repository (DNA)\tDouble membrane with nuclear pores
[[/TABLE]]

[H] Cellular Calculations & Magnification Formula

[T] Under light and electron microscopy, magnification is calculated using the ratio of image size to actual specimen size:

\\[ M = \\frac{\\text{Height of Image }(h_i)}{\\text{Height of Object }(h_o)} = \\frac{\\text{Image Distance }(v)}{\\text{Object Distance }(u)} \\]

[T] For a cell measuring 20 micrometers (\\(20\\,\\mu\\text{m}\\)) magnified 400x under a high-power objective:

\\[ \\text{Observed Size} = 20\\,\\mu\\text{m} \\times 400 = 8000\\,\\mu\\text{m} = 8\\,\\text{mm} \\]

[H] Active vs Passive Transport

[Q] What is the key difference between Osmosis and Active Transport?

[T] **Osmosis** is the passive movement of water molecules across a semi-permeable membrane from an area of higher water concentration to lower water concentration without requiring cellular energy (ATP).

[T] **Active Transport** moves ions or molecules against their concentration gradient (from low to high concentration), which requires energy expenditure in the form of ATP hydrolysis.

[[QUIZ]]
Q: Which organelle contains its own DNA and ribosomes, enabling self-replication?
A) Mitochondria & Plastids
B) Lysosomes
C) Endoplasmic Reticulum
D) Golgi Body
A: A) Mitochondria & Plastids
[[/QUIZ]]

[[QUIZ]]
Q: The cell wall in plant cells is primarily composed of:
A) Cellulose
B) Peptidoglycan
C) Chitin
D) Phospholipids
A: A) Cellulose
[[/QUIZ]]

[H] Summary for Classroom Review
- All living cells arise from pre-existing cells (Virchow's Postulate).
- Plant cells possess cell walls, large central vacuoles, and chloroplasts.
- Animal cells have centrioles for spindle formation during cell division.`
        },
        {
            name: 'Light — Reflection, Refraction & Lens Formula',
            classLevel: 'Class 10',
            subject: 'Physics',
            chapter: 'Chapter 10: Light — Reflection and Refraction',
            topic: 'Mirror Formula, Snell\'s Law & Lens Power',
            tags: ['Physics', 'Optics', 'Ray Optics', 'Class 10', 'Formulas'],
            isFavorite: true,
            type: 'file',
            parentId: 'root',
            content: `[H] Light — Reflection and Refraction: Master Lecture Notes

[T] Light travels in straight lines in a homogeneous transparent medium. When encountering an interface between two different optical media, it undergoes reflection and refraction according to fundamental geometric laws.

[H] Fundamental Laws of Optics

[T] **Law of Reflection:**
1. The incident ray, the reflected ray, and the normal to the reflecting surface at the point of incidence all lie in the same plane.
2. The angle of incidence (\\(i\\)) equals the angle of reflection (\\(r\\)):
\\[ \\angle i = \\angle r \\]

[T] **Snell\'s Law of Refraction:**
For any two given media, the ratio of the sine of the angle of incidence to the sine of the angle of refraction is constant and equals the relative refractive index:

\\[ n_{21} = \\frac{\\sin i}{\\sin r} = \\frac{v_1}{v_2} = \\frac{n_2}{n_1} \\]

[H] Spherical Mirrors & Lens Equations

[T] **Spherical Mirror Formula:**
\\[ \\frac{1}{f} = \\frac{1}{v} + \\frac{1}{u} \\]

[T] **Thin Lens Formula:**
\\[ \\frac{1}{f} = \\frac{1}{v} - \\frac{1}{u} \\]

[T] **Power of a Lens (\\(P\\)):**
\\[ P = \\frac{1}{f\\text{ (in metres)}} \\quad [\\text{Unit: Dioptres (D)}] \\]

[[TABLE]]
Optical Element\tSign of Focal Length (f)\tImage Character (Real/Virtual)\tApplication
Concave Mirror\tNegative (–)\tReal (inverted) or Virtual (magnified)\tHeadlights, Solar furnaces, Shaving mirrors
Convex Mirror\tPositive (+)\tAlways Virtual, Erect & Diminished\tVehicle rear-view mirrors
Convex Lens\tPositive (+)\tReal or Virtual (magnified)\tCameras, Microscopes, Magnifying glass
Concave Lens\tNegative (–)\tAlways Virtual, Erect & Diminished\tMyopia (near-sightedness) correction
[[/TABLE]]

[H] Sample Numerical Problem (Worked Classroom Example)

[T] **Problem:** An object of height \\(4\\,\\text{cm}\\) is placed \\(25\\,\\text{cm}\\) in front of a concave mirror of focal length \\(15\\,\\text{cm}\\). Find the position, nature, and height of the image formed.

[T] **Given Data:**
- Focal length \\(f = -15\\,\\text{cm}\\)
- Object distance \\(u = -25\\,\\text{cm}\\)
- Object height \\(h = +4\\,\\text{cm}\\)

[T] **Using the Mirror Formula:**
\\[ \\frac{1}{v} = \\frac{1}{f} - \\frac{1}{u} = \\frac{1}{-15} - \\frac{1}{-25} = -\\frac{1}{15} + \\frac{1}{25} = \\frac{-5 + 3}{75} = -\\frac{2}{75} \\]
\\[ v = -\\frac{75}{2} = -37.5\\,\\text{cm} \\]

[T] **Magnification & Image Height:**
\\[ m = -\\frac{v}{u} = -\\frac{-37.5}{-25} = -1.5 \\]
\\[ h\' = m \\times h = -1.5 \\times 4\\,\\text{cm} = -6.0\\,\\text{cm} \\]

[T] **Result:** The image is formed \\(37.5\\,\\text{cm}\\) in front of the mirror. It is **Real, Inverted, and Magnified** with height \\(6.0\\,\\text{cm}\\).

[[QUIZ]]
Q: A student needs a lens of power -2.0 D for vision correction. What is the focal length and type of lens?
A) -50 cm, Concave lens
B) +50 cm, Convex lens
C) -20 cm, Concave lens
D) +20 cm, Convex lens
A: A) -50 cm, Concave lens
[[/QUIZ]]`
        },
        {
            name: 'Linear Equations in Two Variables & Graphs',
            classLevel: 'Class 8',
            subject: 'Mathematics',
            chapter: 'Chapter 2: Algebraic Expressions & Equations',
            topic: 'Standard Form, Substitution & Elimination Methods',
            tags: ['Mathematics', 'Algebra', 'Linear Equations', 'Class 8', 'Graphs'],
            isFavorite: false,
            type: 'file',
            parentId: 'root',
            content: `[H] Linear Equations in Two Variables — Complete Study Guide

[T] An equation of the form \\(ax + by + c = 0\\), where \\(a\\), \\(b\\), and \\(c\\) are real numbers and \\(a, b \\neq 0\\), is termed a **linear equation in two variables**.

[H] Methods of Solving Simultaneous Linear Equations

[T] A pair of linear equations can be represented as:
\\[ a_1 x + b_1 y + c_1 = 0 \\]
\\[ a_2 x + b_2 y + c_2 = 0 \\]

[[TABLE]]
Ratio Comparison\tGraphical Representation\tAlgebraic Interpretation\tSystem Consistency
\\(\\frac{a_1}{a_2} \\neq \\frac{b_1}{b_2}\\)\tIntersecting Lines\tUnique Solution\tConsistent System
\\(\\frac{a_1}{a_2} = \\frac{b_1}{b_2} = \\frac{c_1}{c_2}\\)\tCoincident (Overlapping) Lines\tInfinitely Many Solutions\tDependent & Consistent
\\(\\frac{a_1}{a_2} = \\frac{b_1}{b_2} \\neq \\frac{c_1}{c_2}\\)\tParallel Lines\tNo Solution\tInconsistent System
[[/TABLE]]

[H] Worked Elimination Example

[T] Solve the system for \\(x\\) and \\(y\\):
\\[ 2x + 3y = 13 \\quad \\text{--- (1)} \\]
\\[ 5x - 2y = 4 \\quad \\text{--- (2)} \\]

[T] Multiply equation (1) by 2 and equation (2) by 3:
\\[ 4x + 6y = 26 \\]
\\[ 15x - 6y = 12 \\]

[T] Adding both equations yields:
\\[ 19x = 38 \\implies x = 2 \\]

[T] Substitute \\(x = 2\\) into equation (1):
\\[ 2(2) + 3y = 13 \\implies 4 + 3y = 13 \\implies 3y = 9 \\implies y = 3 \\]

[T] **Final Solution Set:** \\((x, y) = (2, 3)\\).

[[QUIZ]]
Q: If a pair of linear equations has no solution, their graphs are:
A) Parallel lines
B) Intersecting lines
C) Coincident lines
D) Perpendicular lines
A: A) Parallel lines
[[/QUIZ]]`
        }
    ];

    async function seedDemoLessonsDirect(dbInstance) {
        const db = dbInstance || state.db;
        if (!db) return;
        return new Promise((resolve, reject) => {
            const tx = db.transaction(['items'], 'readwrite');
            const store = tx.objectStore('items');
            DEMO_LESSONS.forEach(lesson => {
                store.add(normalizeItem(lesson));
            });
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    }

    async function seedDemoLessons() {
        if (!state.db) return;
        await seedDemoLessonsDirect(state.db);
    }

    SF.storage = {
        openDatabase, getItemsByParent, addItem, deleteItemById, getDocumentById, putDocument, getAllItems, replaceAllItems,
        toggleFavorite, recordLastAccessed, updateDocMetadata,
        getSettingValue, setSettingValue, getHighlights, setHighlights,
        getDocProgress, setDocProgress,
        saveSessionState, loadSessionState, getGlobalSettings, setGlobalSettings,
        getBrandingProfile, setBrandingProfile, initBrandingProfile,
        seedDemoLessons, normalizeItem
    };

})(window.SF = window.SF || {});
