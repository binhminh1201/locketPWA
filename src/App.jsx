import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  Crown,
  Download,
  Eye,
  EyeOff,
  Film,
  Grid3X3,
  Heart,
  ImagePlus,
  Layers,
  Link2,
  Lock,
  LogOut,
  Maximize2,
  MessageCircle,
  Minimize2,
  Move,
  Play,
  RefreshCw,
  RotateCcw,
  Scissors,
  Search,
  Send,
  Share2,
  Smartphone,
  Sparkles,
  SwitchCamera,
  Trash2,
  Unlink,
  Users,
  X,
} from 'lucide-react';
import { api, getToken, setToken } from './api.js';
import {
  CAMERA_THEMES,
  NATIVE_OVERLAY_PRESETS,
  OVERLAY_CATEGORIES,
  PRO_FILTERS,
  formatOverlayPillStyle,
} from './data/locketPresets.js';
import {
  extractVideoThumbnailBlob,
  renderSquareMomentBlob,
} from './utils/canvasRender.js';

const AVATAR_CHOICES = ['👑', '⚡', '🔥', '🦊', '🐱', '🌙', '🎧', '💎'];
const QUICK_REACTIONS = ['❤️', '🔥', '😂', '🥹', '✨'];
const LOCKET_BRIDGE_KEY = 'locket_bridge_session_v1';
const THEME_STORAGE_KEY = 'locket_gold_camera_theme';
const INSTALL_DISMISSED_KEY = 'locket_install_banner_dismissed_v1';

function detectInstallEnv() {
  if (typeof window === 'undefined') {
    return { isStandalone: false, isIOS: false, isInAppBrowser: false, isIOSSafari: false };
  }
  const ua = navigator.userAgent || '';
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator.standalone === true;
  const isIOS =
    /iphone|ipad|ipod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isInAppBrowser = /FBAN|FBAV|Instagram|Zalo|Line|TikTok|Messenger|MicroMessenger/i.test(ua);
  const isIOSSafari =
    isIOS && /safari/i.test(ua) && !/crios|fxios|edgios|opios/i.test(ua) && !isInAppBrowser;
  return { isStandalone, isIOS, isInAppBrowser, isIOSSafari };
}

function loadLocketSession() {
  try {
    const raw = localStorage.getItem(LOCKET_BRIDGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveLocketSession(session) {
  if (session) localStorage.setItem(LOCKET_BRIDGE_KEY, JSON.stringify(session));
  else localStorage.removeItem(LOCKET_BRIDGE_KEY);
}

function formatTimeSec(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const rem = (s % 60).toFixed(1).padStart(4, '0');
  return `${mins}:${rem}`;
}

function loadCachedFeed(uid) {
  if (!uid) return [];
  try {
    const raw = localStorage.getItem(`locket_feed_cache_${uid}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveCachedFeed(uid, list) {
  if (!uid) return;
  try {
    localStorage.setItem(`locket_feed_cache_${uid}`, JSON.stringify(list.slice(0, 160)));
  } catch {
    // storage full
  }
}

function formatRelativeTime(iso) {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'vừa xong';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}p`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}g`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}ng`;
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatExactViewTime(iso) {
  if (!iso) return 'Đã xem';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Đã xem';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return `${hh}:${mm} · Hôm nay`;
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  const isYesterday =
    d.getFullYear() === yest.getFullYear() &&
    d.getMonth() === yest.getMonth() &&
    d.getDate() === yest.getDate();
  if (isYesterday) return `${hh}:${mm} · Hôm qua`;
  const dd = String(d.getDate()).padStart(2, '0');
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  return `${hh}:${mm} · ${dd}/${mo}`;
}

function buildScriptableCode(jsonUrl, appUrl) {
  return `// Locket Gold Widget (iOS Scriptable)
const API_URL = "${jsonUrl}";
const APP_URL = "${appUrl}";

const w = new ListWidget();
w.url = APP_URL;
w.setPadding(12, 12, 12, 12);
w.backgroundColor = new Color("#0A0A0C");

try {
  const data = await new Request(API_URL).loadJSON();
  if (!data.empty && data.imageUrl) {
    const img = await new Request(data.imageUrl).loadImage();
    w.backgroundImage = img;
    w.addSpacer();

    const row = w.addStack();
    row.backgroundColor = new Color("#000000", 0.62);
    row.cornerRadius = 12;
    row.setPadding(5, 9, 5, 9);
    const label = data.caption
      ? \`\${data.authorName}: \${data.caption}\`
      : \`\${data.authorAvatar || "✨"} \${data.authorName}\`;
    const txt = row.addText(label);
    txt.font = Font.boldSystemFont(12);
    txt.textColor = Color.white();
    txt.lineLimit = 1;
  } else {
    const t = w.addText("Locket Gold\\nChưa có ảnh mới");
    t.textColor = new Color("#FFE066");
    t.font = Font.boldSystemFont(14);
    t.centerAlignText();
  }
} catch (err) {
  const t = w.addText("Không tải được ảnh");
  t.textColor = Color.red();
  t.font = Font.systemFont(12);
}

if (config.runsInWidget) Script.setWidget(w);
else await w.presentSmall();
Script.complete();`;
}

export default function App() {
  // === AUTH & SESSION ===
  const [authReady, setAuthReady] = useState(false);
  const [me, setMe] = useState(null);
  const [friends, setFriends] = useState([]);
  const [widgetInfo, setWidgetInfo] = useState(null);

  const [loginScreen, setLoginScreen] = useState('welcome');
  const [authMode, setAuthMode] = useState('login');
  const [showPass, setShowPass] = useState(false);
  const [showAdvancedKey, setShowAdvancedKey] = useState(false);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [avatarEmoji, setAvatarEmoji] = useState('👑');
  const [authLoading, setAuthLoading] = useState(false);

  // Locket Original Session
  const [locketSession, setLocketSession] = useState(() => loadLocketSession());
  const [lkEmail, setLkEmail] = useState('');
  const [lkPassword, setLkPassword] = useState('');
  const [lkApiKey, setLkApiKey] = useState(() => loadLocketSession()?.apiKey || '');
  const [lkAppCheck, setLkAppCheck] = useState(() => loadLocketSession()?.appCheckToken || '');
  const [lkDirectToken, setLkDirectToken] = useState('');
  const [lkDirectUid, setLkDirectUid] = useState('');
  const [syncToLocket, setSyncToLocket] = useState(true);

  // === NAVIGATION & SHEETS (Authentic Locket UX) ===
  const [view, setView] = useState('camera'); // 'camera' | 'feed' | 'grid'
  const [showFriendsSheet, setShowFriendsSheet] = useState(false);
  const [showProfileSheet, setShowProfileSheet] = useState(false);
  const [showWidgetBox, setShowWidgetBox] = useState(false);
  const [installEnv, setInstallEnv] = useState(() => detectInstallEnv());
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState(null);
  const [showInstallSheet, setShowInstallSheet] = useState(false);
  const [installBannerDismissed, setInstallBannerDismissed] = useState(
    () => localStorage.getItem(INSTALL_DISMISSED_KEY) === '1'
  );
  const [friendSearch, setFriendSearch] = useState('');
  const [themeId, setThemeId] = useState(() => localStorage.getItem(THEME_STORAGE_KEY) || 'gold');

  const [toast, setToast] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [lastLocketError, setLastLocketError] = useState('');

  // === FEED & FRIENDS DATA ===
  const [moments, setMoments] = useState([]);
  const [lkFeed, setLkFeed] = useState(() => loadCachedFeed(loadLocketSession()?.localId));
  const [lkFeedLoading, setLkFeedLoading] = useState(false);
  const [lkNextCursor, setLkNextCursor] = useState('');
  const [lkHasMore, setLkHasMore] = useState(false);
  const [lkFriends, setLkFriends] = useState([]);
  const [lkSelf, setLkSelf] = useState(null);
  const [lkFriendsLoading, setLkFriendsLoading] = useState(false);
  const [feedSource, setFeedSource] = useState(() => (loadLocketSession() ? 'locket' : 'pwa'));
  const [selectedFriendUid, setSelectedFriendUid] = useState('all');
  const [focusMomentId, setFocusMomentId] = useState('');
  const swipeStartYRef = useRef(null);

  // Moment Viewers Sheet (Who viewed + exact timestamp)
  const [viewsSheetMoment, setViewsSheetMoment] = useState(null);
  const [viewsCache, setViewsCache] = useState({}); // { [momentId]: { count, viewers, error } }
  const [viewsLoading, setViewsLoading] = useState(false);

  // Locket Chat (Inbox + Active Thread + Inline Photo Replies)
  const [lkConversations, setLkConversations] = useState([]);
  const [lkChatLoading, setLkChatLoading] = useState(false);
  const [activeChatPeer, setActiveChatPeer] = useState(null); // { uid, name, avatarUrl, conversationId }
  const [chatMessages, setChatMessages] = useState([]);
  const [chatMsgLoading, setChatMsgLoading] = useState(false);
  const [chatDraft, setChatDraft] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [momentReplyText, setMomentReplyText] = useState({}); // { [momentId]: string }
  const [momentReplySending, setMomentReplySending] = useState({});
  const chatEndRef = useRef(null);

  // Floating Reaction Bursts: { [momentId]: [{ id, emoji, left }] }
  const [bursts, setBursts] = useState({});

  // Monthly Recap Slideshow (Locket Gold Feature!)
  const [recapOpen, setRecapOpen] = useState(false);
  const [recapIndex, setRecapIndex] = useState(0);

  // === CAMERA & GOLD CUSTOMIZER STUDIO ===
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileInputRef = useRef(null);
  const nativeCameraInputRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const holdTimerRef = useRef(null);
  const isHoldingRecordRef = useRef(false);
  const previewImgRef = useRef(null);
  const previewVideoRef = useRef(null);
  const frameBoxRef = useRef(null);
  const dragStateRef = useRef(null);

  const [facingMode, setFacingMode] = useState('user');
  const [liveZoom, setLiveZoom] = useState(1);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [cameraReady, setCameraReady] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [draft, setDraft] = useState(null); // { type: 'image'|'video', url, file? }
  const [studioTab, setStudioTab] = useState('caption'); // 'caption' | 'frame' | 'color'

  // Precision Crop / Pan / Fit & Video Trimmer State
  const [panX, setPanX] = useState(0);
  const [panY, setPanY] = useState(0);
  const [fitMode, setFitMode] = useState('fill'); // 'fill' | 'fit'
  const [isDraggingFrame, setIsDraggingFrame] = useState(false);
  const [videoDuration, setVideoDuration] = useState(0);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [videoCurTime, setVideoCurTime] = useState(0);

  // Native Locket Overlay Editor State
  const [overlayCategory, setOverlayCategory] = useState('custom');
  const [selectedPresetKey, setSelectedPresetKey] = useState('standard_gold');
  const [caption, setCaption] = useState('');
  const [customColor1, setCustomColor1] = useState('#FF5F6D');
  const [customColor2, setCustomColor2] = useState('#FFC371');
  const [customTextColor, setCustomTextColor] = useState('#FFFFFF');
  const [customIcon, setCustomIcon] = useState('✨');

  const [filterId, setFilterId] = useState('none');
  const [zoom, setZoom] = useState(1);
  const [bakeOverlays, setBakeOverlays] = useState(false);
  const [isPrivatePost, setIsPrivatePost] = useState(false);
  const [lkSelectedRecipients, setLkSelectedRecipients] = useState(['all']);
  const [uploading, setUploading] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState('');

  const activeTheme = useMemo(
    () => CAMERA_THEMES.find((t) => t.id === themeId) || CAMERA_THEMES[0],
    [themeId]
  );

  // Apply dynamic theme CSS vars
  useEffect(() => {
    localStorage.setItem(THEME_STORAGE_KEY, activeTheme.id);
    const root = document.documentElement;
    root.style.setProperty('--theme-ring', activeTheme.ring);
    root.style.setProperty('--theme-glow', activeTheme.glow);
    root.style.setProperty('--gold', activeTheme.accent);
    root.style.setProperty('--gold-light', activeTheme.accentLight);
  }, [activeTheme]);

  function showToast(msg) {
    setToast(msg);
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(() => setToast(''), 2600);
  }

  async function loadSession() {
    if (!getToken()) {
      setAuthReady(true);
      return;
    }
    try {
      const data = await api.me();
      setMe(data.user);
      setFriends(data.friends || []);
      setWidgetInfo(data.widget || null);
    } catch {
      setToken('');
      setMe(null);
    } finally {
      setAuthReady(true);
    }
  }

  async function loadMoments() {
    try {
      const data = await api.getMoments('all');
      setMoments(data.moments || []);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadSession();
  }, []);

  // Capture Android/Chrome native PWA install prompt & detect standalone install
  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    const onInstalled = () => {
      setDeferredInstallPrompt(null);
      setShowInstallSheet(false);
      setInstallEnv((prev) => ({ ...prev, isStandalone: true }));
      showToast('Đã thêm ra màn hình chính');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  async function handleTriggerInstall() {
    if (deferredInstallPrompt) {
      try {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice?.outcome === 'accepted') {
          setDeferredInstallPrompt(null);
          return;
        }
      } catch {
        // fall through to guide sheet
      }
    }
    setShowInstallSheet(true);
  }

  function dismissInstallBanner() {
    setInstallBannerDismissed(true);
    try {
      localStorage.setItem(INSTALL_DISMISSED_KEY, '1');
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    if (me) loadMoments();
  }, [me]);

  useEffect(() => {
    if (me && locketSession) {
      setFeedSource('locket');
      syncLocketAll(locketSession);
    }
  }, [me, locketSession?.localId]);

  // Camera lifecycle
  useEffect(() => {
    const shouldRun = Boolean(me && view === 'camera' && !draft && !recapOpen);
    if (!shouldRun) {
      stopCamera();
      return;
    }
    let cancelled = false;
    startCamera(facingMode, () => cancelled);
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [me, view, draft, facingMode, recapOpen]);

  // Recording duration counter (auto-stop at 15s)
  useEffect(() => {
    if (!isRecording) {
      setRecordSec(0);
      return;
    }
    const t = window.setInterval(() => {
      setRecordSec((s) => {
        if (s + 0.1 >= 15) {
          stopLiveVideoRecording();
          return 15;
        }
        return +(s + 0.1).toFixed(1);
      });
    }, 100);
    return () => window.clearInterval(t);
  }, [isRecording]);

  function stopCamera() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
    setIsRecording(false);
  }

  async function startCamera(facing, isCancelled = () => false) {
    stopCamera();
    setCameraError('');
    setCameraReady(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Trình duyệt chặn camera trực tiếp.');
      return;
    }
    const constraintsList = [
      { video: { facingMode: { ideal: facing }, width: { ideal: 1080 }, height: { ideal: 1080 } }, audio: false },
      { video: { facingMode: facing }, audio: false },
      { video: true, audio: false },
    ];
    let stream = null;
    for (const c of constraintsList) {
      try {
        stream = await navigator.mediaDevices.getUserMedia(c);
        break;
      } catch {
        // try next fallback constraint
      }
    }
    if (!stream) {
      if (!isCancelled()) setCameraError('Chưa cấp quyền camera.');
      return;
    }
    if (isCancelled()) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    streamRef.current = stream;
    const v = videoRef.current;
    if (v) {
      v.setAttribute('playsinline', 'true');
      v.muted = true;
      v.srcObject = stream;
      try {
        await v.play();
        if (!isCancelled()) setCameraReady(true);
      } catch {
        // iOS may require tap gesture to start playback
      }
    }
  }

  // === LOCKET AUTH & SYNC ===
  async function ensureFreshLocketSession() {
    if (!locketSession) return null;
    const isNearExpiry = locketSession.expiresAt && Date.now() > locketSession.expiresAt - 120000;
    if (!isNearExpiry || !locketSession.refreshToken) return locketSession;
    try {
      const refreshed = await api.locketRefresh({
        refreshToken: locketSession.refreshToken,
        apiKey: locketSession.apiKey,
      });
      const updated = {
        ...locketSession,
        idToken: refreshed.idToken,
        refreshToken: refreshed.refreshToken,
        localId: refreshed.localId || locketSession.localId,
        expiresAt: Date.now() + (refreshed.expiresIn || 3600) * 1000,
      };
      setLocketSession(updated);
      saveLocketSession(updated);
      return updated;
    } catch {
      return locketSession;
    }
  }

  async function handleUnifiedLocketLogin(e) {
    e.preventDefault();
    setAuthLoading(true);
    try {
      const payload =
        loginScreen === 'locket_token'
          ? {
              idToken: lkDirectToken.trim(),
              localId: lkDirectUid.trim(),
              email: lkEmail.trim() || undefined,
            }
          : {
              email: lkEmail.trim(),
              password: lkPassword,
              apiKey: lkApiKey.trim() || undefined,
            };
      const res = await api.locketSignInUnified(payload);
      setToken(res.token);
      const session = {
        ...res.locket,
        apiKey: lkApiKey.trim(),
        appCheckToken: lkAppCheck.trim(),
        expiresAt: Date.now() + (res.locket.expiresIn || 3600) * 1000,
      };
      setLocketSession(session);
      saveLocketSession(session);
      setSyncToLocket(true);
      setFeedSource('locket');
      setLkPassword('');
      await loadSession();
      syncLocketAll(session);
      showToast(`Chào ${res.locket.displayName} 👑`);
    } catch (err) {
      if (err.message.includes('LOCKET_FIREBASE_API_KEY')) setShowAdvancedKey(true);
      showToast(err.message);
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthLoading(true);
    try {
      const res =
        authMode === 'register'
          ? await api.register({ username, displayName, password, avatarEmoji })
          : await api.login({ username, password });
      setToken(res.token);
      await loadSession();
      showToast('Đã vào Locket Gold!');
    } catch (err) {
      showToast(err.message);
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleLogout() {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    stopCamera();
    setToken('');
    saveLocketSession(null);
    setLocketSession(null);
    setMe(null);
    setLkFeed([]);
    setLkFriends([]);
    setLkSelf(null);
    setDraft(null);
    setShowProfileSheet(false);
    setLoginScreen('welcome');
  }

  async function loadLocketFriends(explicitSession = null, extraUids = []) {
    const sess = explicitSession || (await ensureFreshLocketSession());
    if (!sess) return;
    setLkFriendsLoading(true);
    try {
      const res = await api.locketFriends({
        idToken: sess.idToken,
        localId: sess.localId,
        appCheckToken: sess.appCheckToken || undefined,
        extraUids,
      });
      setLkFriends(res.friends || []);
      if (res.self) setLkSelf(res.self);
    } catch {
      // silent
    } finally {
      setLkFriendsLoading(false);
    }
  }

  async function loadLocketFeed(
    explicitSession = null,
    { append = false, targetUid = 'all', limit = 45, friendUidsOverride = null } = {}
  ) {
    const sess = explicitSession || (await ensureFreshLocketSession());
    if (!sess) return [];
    setLkFeedLoading(true);
    try {
      const knownFriendUids = friendUidsOverride || lkFriends.map((f) => f.uid);
      const res = await api.locketFeed({
        idToken: sess.idToken,
        localId: sess.localId,
        appCheckToken: sess.appCheckToken || undefined,
        cursorDate: append ? lkNextCursor : undefined,
        targetUid: targetUid && targetUid !== 'all' ? targetUid : undefined,
        allFriendUids: knownFriendUids,
        limit,
      });
      const incoming = res.moments || [];
      setLkFeed((prev) => {
        const merged = (() => {
          if (!append && targetUid === 'all') {
            const seen = new Set(incoming.map((x) => x.id));
            return [...incoming, ...prev.filter((x) => !seen.has(x.id))].sort(
              (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            );
          }
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...incoming.filter((x) => !seen.has(x.id))].sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        })();
        saveCachedFeed(sess.localId, merged);
        return merged;
      });
      setLkNextCursor(res.nextCursor || '');
      setLkHasMore(Boolean(res.hasMore));
      return incoming;
    } catch (err) {
      showToast(`Locket: ${err.message}`);
      return [];
    } finally {
      setLkFeedLoading(false);
    }
  }

  async function syncLocketAll(explicitSession = null) {
    const sess = explicitSession || (await ensureFreshLocketSession());
    if (!sess) return;
    const list = await loadLocketFeed(sess, { append: false, targetUid: 'all', limit: 45 });
    const discovered = [...new Set(list.map((m) => m.user).filter(Boolean))];
    await Promise.all([loadLocketFriends(sess, discovered), loadLocketConversations(sess)]);
  }

  // === LOCKET CHAT ===
  async function loadLocketConversations(explicitSession = null) {
    const sess = explicitSession || (await ensureFreshLocketSession());
    if (!sess) return [];
    setLkChatLoading(true);
    try {
      const res = await api.locketConversations({
        idToken: sess.idToken,
        localId: sess.localId,
        appCheckToken: sess.appCheckToken || undefined,
      });
      const list = res.conversations || [];
      setLkConversations(list);
      return list;
    } catch {
      return [];
    } finally {
      setLkChatLoading(false);
    }
  }

  async function loadChatThreadMessages(peer, { silent = false } = {}) {
    if (!peer) return;
    const sess = await ensureFreshLocketSession();
    if (!sess) return;
    if (!silent) setChatMsgLoading(true);
    try {
      const res = await api.locketMessages({
        idToken: sess.idToken,
        localId: sess.localId,
        conversationId: peer.conversationId || undefined,
        peerUid: peer.uid,
      });
      if (res.conversationId && !peer.conversationId) {
        setActiveChatPeer((prev) =>
          prev && prev.uid === peer.uid ? { ...prev, conversationId: res.conversationId } : prev
        );
      }
      setChatMessages(res.messages || []);
    } catch {
      // ignore transient poll error
    } finally {
      if (!silent) setChatMsgLoading(false);
    }
  }

  async function openChatWithPeer({ uid, name, avatarUrl, conversationId = '' }) {
    if (!uid) return;
    const existing = lkConversations.find((c) => c.peerUid === uid);
    const friend = lkFriends.find((f) => f.uid === uid);
    const peer = {
      uid,
      name: name || friend?.displayName || existing?.peerName || uid.slice(0, 8),
      avatarUrl: avatarUrl || friend?.profilePictureUrl || existing?.peerAvatarUrl || '',
      conversationId: conversationId || existing?.conversationId || '',
    };
    setShowFriendsSheet(false);
    setActiveChatPeer(peer);
    setChatMessages([]);
    setView('chat');
    await loadChatThreadMessages(peer);
    const sess = await ensureFreshLocketSession();
    if (sess) {
      api
        .locketChatRead({
          idToken: sess.idToken,
          conversationId: peer.conversationId || undefined,
          peerUid: peer.uid,
          appCheckToken: sess.appCheckToken || undefined,
        })
        .catch(() => {});
      setLkConversations((prev) =>
        prev.map((c) => (c.peerUid === uid ? { ...c, unreadCount: 0, isRead: true } : c))
      );
    }
  }

  async function handleSendDirectChat(e) {
    e?.preventDefault();
    const text = chatDraft.trim();
    if (!text || !activeChatPeer || chatSending) return;
    const sess = await ensureFreshLocketSession();
    if (!sess) return;
    setChatSending(true);
    const optimisticId = `tmp_${Date.now()}`;
    setChatDraft('');
    setChatMessages((prev) => [
      ...prev,
      {
        id: optimisticId,
        isMe: true,
        text,
        createdAt: new Date().toISOString(),
        createdAtSec: Math.floor(Date.now() / 1000),
        reactions: [],
      },
    ]);
    try {
      const res = await api.locketChatSend({
        idToken: sess.idToken,
        localId: sess.localId,
        receiverUid: activeChatPeer.uid,
        text,
        appCheckToken: sess.appCheckToken || undefined,
      });
      const nextPeer =
        res.conversationId && !activeChatPeer.conversationId
          ? { ...activeChatPeer, conversationId: res.conversationId }
          : activeChatPeer;
      if (nextPeer !== activeChatPeer) setActiveChatPeer(nextPeer);
      loadChatThreadMessages(nextPeer, { silent: true });
      loadLocketConversations(sess);
    } catch (err) {
      setChatMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      setChatDraft(text);
      showToast(err.message);
    } finally {
      setChatSending(false);
    }
  }

  async function handleReplyToMoment(moment) {
    const text = (momentReplyText[moment.id] || '').trim();
    if (!text || !moment.user || momentReplySending[moment.id]) return;
    const sess = await ensureFreshLocketSession();
    if (!sess) return;
    setMomentReplySending((prev) => ({ ...prev, [moment.id]: true }));
    try {
      await api.locketChatSend({
        idToken: sess.idToken,
        localId: sess.localId,
        receiverUid: moment.user,
        momentUid: moment.id,
        text,
        appCheckToken: sess.appCheckToken || undefined,
      });
      setMomentReplyText((prev) => ({ ...prev, [moment.id]: '' }));
      showToast('Đã gửi tin nhắn');
      loadLocketConversations(sess);
    } catch (err) {
      showToast(err.message);
    } finally {
      setMomentReplySending((prev) => ({ ...prev, [moment.id]: false }));
    }
  }

  async function handleSelectFriendDeepHistory(uid) {
    setSelectedFriendUid(uid);
    setFeedSource('locket');
    setView('feed');
    setShowFriendsSheet(false);
    if (locketSession) {
      const friendUids = lkFriends.map((f) => f.uid);
      await loadLocketFeed(null, {
        append: false,
        targetUid: uid,
        limit: 45,
        friendUidsOverride: friendUids,
      });
    }
  }

  // === STUDIO ACTIONS ===
  const activePreset = useMemo(
    () => NATIVE_OVERLAY_PRESETS.find((p) => p.key === selectedPresetKey) || NATIVE_OVERLAY_PRESETS[0],
    [selectedPresetKey]
  );

  const resolvedOverlay = useMemo(() => {
    const isCustomColor = activePreset.isColorPicker;
    const colors = isCustomColor ? [customColor1, customColor2] : activePreset.colors || [];
    const textColor = isCustomColor ? customTextColor : activePreset.text_color || '#FFFFFF';
    const icon = isCustomColor ? customIcon : activePreset.icon || '';
    const defaultText = activePreset.dynamicDefault
      ? activePreset.dynamicDefault()
      : activePreset.text || '';
    const finalText = caption.trim() || defaultText;
    return {
      overlay_id: activePreset.overlay_id,
      type: activePreset.type,
      text: finalText,
      icon,
      colors,
      text_color: textColor,
    };
  }, [activePreset, caption, customColor1, customColor2, customTextColor, customIcon]);

  function handleSelectPreset(preset) {
    setSelectedPresetKey(preset.key);
    if (preset.dynamicDefault) {
      setCaption(preset.dynamicDefault());
    } else if (preset.text) {
      setCaption(preset.text);
    }
  }

  function handleCapturePhoto() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      if (cameraError || !navigator.mediaDevices?.getUserMedia) {
        nativeCameraInputRef.current?.click();
      } else {
        startCamera(facingMode);
      }
      return;
    }
    setShutterFlash(true);
    setTimeout(() => setShutterFlash(false), 260);
    const canvas = document.createElement('canvas');
    const side = Math.min(video.videoWidth, video.videoHeight) / liveZoom;
    canvas.width = 1020;
    canvas.height = 1020;
    const ctx = canvas.getContext('2d');
    const sx = (video.videoWidth - side) / 2;
    const sy = (video.videoHeight - side) / 2;
    if (facingMode === 'user') {
      ctx.translate(1020, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, sx, sy, side, side, 0, 0, 1020, 1020);
    setDraft({ type: 'image', url: canvas.toDataURL('image/jpeg', 0.94), fromCamera: true });
    setZoom(1);
    setPanX(0);
    setPanY(0);
    setFitMode('fill');
  }

  function startLiveVideoRecording() {
    const stream = streamRef.current;
    if (!stream || typeof MediaRecorder === 'undefined') return;
    try {
      const mimeType = MediaRecorder.isTypeSupported('video/mp4')
        ? 'video/mp4'
        : MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
          ? 'video/webm;codecs=vp8'
          : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      recordedChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const chunks = recordedChunksRef.current;
        recordedChunksRef.current = [];
        setIsRecording(false);
        if (!chunks.length) return;
        const type = recorder.mimeType || 'video/mp4';
        const ext = type.includes('webm') ? 'webm' : 'mp4';
        const blob = new Blob(chunks, { type });
        const file = new File([blob], `locket_rec_${Date.now()}.${ext}`, { type });
        const url = URL.createObjectURL(blob);
        setDraft({ type: 'video', url, file, fromCamera: true });
        setZoom(1);
        setPanX(0);
        setPanY(0);
        setFitMode('fill');
        setStudioTab('caption');
      };
      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
    } catch {
      setIsRecording(false);
    }
  }

  function stopLiveVideoRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        setIsRecording(false);
      }
    }
  }

  function handleShutterPointerDown(e) {
    e.preventDefault();
    isHoldingRecordRef.current = false;
    if (!streamRef.current || !videoRef.current?.videoWidth) return;
    window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = window.setTimeout(() => {
      isHoldingRecordRef.current = true;
      startLiveVideoRecording();
    }, 360);
  }

  function handleShutterPointerUp() {
    window.clearTimeout(holdTimerRef.current);
    if (isHoldingRecordRef.current) {
      isHoldingRecordRef.current = false;
      stopLiveVideoRecording();
      return;
    }
    handleCapturePhoto();
  }

  function handleShutterPointerCancel() {
    window.clearTimeout(holdTimerRef.current);
    if (isHoldingRecordRef.current) {
      isHoldingRecordRef.current = false;
      stopLiveVideoRecording();
    }
  }

  function handlePickGallery(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    const url = URL.createObjectURL(file);
    setDraft({ type: isVideo ? 'video' : 'image', url, file, fromCamera: false });
    setZoom(1);
    setPanX(0);
    setPanY(0);
    setFitMode('fill');
    setVideoDuration(0);
    setTrimStart(0);
    setTrimEnd(0);
    setStudioTab(isVideo ? 'frame' : 'caption');
    setView('camera');
    e.target.value = '';
  }

  function clearDraft() {
    if (draft?.url?.startsWith('blob:')) URL.revokeObjectURL(draft.url);
    setDraft(null);
    setCaption('');
    setFilterId('none');
    setZoom(1);
    setPanX(0);
    setPanY(0);
    setFitMode('fill');
    setVideoDuration(0);
    setTrimStart(0);
    setTrimEnd(0);
    setIsPrivatePost(false);
  }

  function resetFraming() {
    setZoom(1);
    setPanX(0);
    setPanY(0);
    setFitMode('fill');
  }

  // Direct finger / mouse drag inside the 1:1 squircle to align crop region
  function handleFramePointerDown(e) {
    if (!draft) return;
    if (e.target.closest('button, input')) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setIsDraggingFrame(true);
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origPanX: panX,
      origPanY: panY,
      boxSize: frameBoxRef.current?.clientWidth || 340,
    };
  }

  function handleFramePointerMove(e) {
    const st = dragStateRef.current;
    if (!st) return;
    const sensitivity = 2.1;
    const dx = ((e.clientX - st.startX) / st.boxSize) * sensitivity;
    const dy = ((e.clientY - st.startY) / st.boxSize) * sensitivity;
    setPanX(Math.max(-1, Math.min(1, st.origPanX + dx)));
    setPanY(Math.max(-1, Math.min(1, st.origPanY + dy)));
  }

  function handleFramePointerUp() {
    dragStateRef.current = null;
    setIsDraggingFrame(false);
  }

  function handleDraftVideoLoaded(e) {
    const dur = e.currentTarget.duration;
    if (Number.isFinite(dur) && dur > 0) {
      setVideoDuration(dur);
      setTrimStart(0);
      setTrimEnd(Math.min(dur, 15));
      setVideoCurTime(0);
    }
  }

  function handleDraftVideoTimeUpdate(e) {
    const v = e.currentTarget;
    setVideoCurTime(v.currentTime);
    if (trimEnd > trimStart + 0.3 && (v.currentTime >= trimEnd || v.currentTime < trimStart - 0.15)) {
      v.currentTime = trimStart;
    }
  }

  function seekDraftVideo(sec) {
    if (previewVideoRef.current) {
      previewVideoRef.current.currentTime = sec;
      setVideoCurTime(sec);
    }
  }

  function toggleLkRecipient(uid) {
    if (uid === 'all') {
      setLkSelectedRecipients(['all']);
      setIsPrivatePost(false);
      return;
    }
    setIsPrivatePost(false);
    setLkSelectedRecipients((prev) => {
      const cleaned = prev.filter((x) => x !== 'all');
      const next = cleaned.includes(uid) ? cleaned.filter((x) => x !== uid) : [...cleaned, uid];
      return next.length === 0 ? ['all'] : next;
    });
  }

  async function buildPreparedMedia() {
    if (draft.type === 'video' && draft.file) {
      // Skip slow client-side video seeking (4.5s hang on iOS Safari); server FFmpeg extracts exact cropped WebP thumbnail in ~0.3s
      return {
        mediaBlob: draft.file,
        mediaName: draft.file.name || `locket_${Date.now()}.mp4`,
        thumbBlob: null,
      };
    }
    const imgEl = previewImgRef.current;
    if (!imgEl) throw new Error('Ảnh xem trước chưa sẵn sàng.');
    const mediaBlob = await renderSquareMomentBlob({
      source: imgEl,
      mirror: false,
      zoom,
      panX,
      panY,
      fitMode,
      filterId,
      caption: resolvedOverlay.text,
      overlayIcon: resolvedOverlay.icon,
      overlayColors: resolvedOverlay.colors,
      overlayTextColor: resolvedOverlay.text_color,
      bakeOverlay: bakeOverlays,
      size: 1020,
    });
    return {
      mediaBlob,
      mediaName: mediaBlob.type === 'image/webp' ? `locket_${Date.now()}.webp` : `locket_${Date.now()}.jpg`,
      thumbBlob: null,
    };
  }

  async function handleSaveOrShareDraft() {
    if (!draft) return;
    try {
      const { mediaBlob, mediaName } = await buildPreparedMedia();
      const file = new File([mediaBlob], mediaName, { type: mediaBlob.type });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Locket Gold' });
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(mediaBlob);
        a.download = mediaName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        showToast('Đã lưu ảnh về máy!');
      }
    } catch {
      // user cancelled share
    }
  }

  async function handlePublishMoment() {
    if (!draft) return;
    setUploading(true);
    setLastLocketError('');
    const startedAt = Date.now();
    const baseMsg =
      draft.type === 'video'
        ? 'Đang cắt & nén video lên Locket'
        : 'Đang xuất ảnh 1:1 & đẩy lên Locket';
    setUploadProgressText(`${baseMsg}... (0s)`);
    const timer = window.setInterval(() => {
      const sec = Math.floor((Date.now() - startedAt) / 1000);
      setUploadProgressText(`${baseMsg}... (${sec}s)`);
    }, 1000);
    try {
      const { mediaBlob, mediaName, thumbBlob } = await buildPreparedMedia();

      // 1. Push natively to Locket Original FIRST
      let locketSynced = false;
      let locketErr = '';
      if (locketSession && syncToLocket) {
        try {
          const fresh = await ensureFreshLocketSession();
          const lkForm = new FormData();
          lkForm.append('media', mediaBlob, mediaName);
          if (thumbBlob) lkForm.append('thumbnail', thumbBlob, 'thumb.webp');
          lkForm.append('idToken', fresh.idToken);
          lkForm.append('localId', fresh.localId);
          lkForm.append('caption', resolvedOverlay.text);
          lkForm.append('isPrivate', String(isPrivatePost));
          lkForm.append('recipients', JSON.stringify(lkSelectedRecipients));
          if (draft.type === 'video') {
            lkForm.append('trimStart', String(trimStart.toFixed(2)));
            if (trimEnd > trimStart + 0.4) lkForm.append('trimEnd', String(trimEnd.toFixed(2)));
            lkForm.append('zoom', String(zoom.toFixed(2)));
            lkForm.append('panX', String(panX.toFixed(3)));
            lkForm.append('panY', String(panY.toFixed(3)));
            lkForm.append('fitMode', fitMode);
          }
          if (resolvedOverlay.text || resolvedOverlay.icon) {
            lkForm.append('overlayJson', JSON.stringify(resolvedOverlay));
          }
          if (fresh.appCheckToken) lkForm.append('appCheckToken', fresh.appCheckToken);
          await api.locketUpload(lkForm);
          locketSynced = true;
        } catch (err) {
          locketErr = err.message || 'Lỗi kết nối server upload Locket.';
        }
      }

      if (locketErr) {
        // Keep draft intact so user doesn't lose their crop/trim/caption!
        setLastLocketError(locketErr);
        showToast('Đăng Locket lỗi — xem khung đỏ ở trên');
        return;
      }

      // 2. Mirror lightweight media to PWA/Widget
      let pwaSaved = false;
      try {
        const pwaBlob =
          draft.type === 'video' && mediaBlob.size > 8_000_000 && thumbBlob ? thumbBlob : mediaBlob;
        const pwaName = pwaBlob === thumbBlob ? `thumb_${Date.now()}.webp` : mediaName;
        if (pwaBlob.size <= 9_500_000) {
          const pwaForm = new FormData();
          pwaForm.append('media', pwaBlob, pwaName);
          pwaForm.append('caption', resolvedOverlay.text);
          pwaForm.append('captionStyle', selectedPresetKey);
          pwaForm.append('filter', filterId);
          pwaForm.append('recipients', JSON.stringify(['all']));
          await api.uploadMoment(pwaForm);
          pwaSaved = true;
        }
      } catch {
        // secondary backup optional
      }

      clearDraft();
      await loadMoments();
      if (locketSynced) {
        setLastLocketError('');
        await loadLocketFeed(null, { append: false, targetUid: 'all', limit: 30 });
        setFeedSource('locket');
        setSelectedFriendUid('all');
        setView('feed');
        showToast('Đã gửi lên Locket');
      } else if (pwaSaved) {
        setView('feed');
        showToast('Đã đăng');
      } else {
        setLastLocketError('Chưa bật đồng bộ Locket hoặc file vượt 9.5MB.');
      }
    } catch (err) {
      setLastLocketError(err.message || 'Lỗi không xác định khi xử lý media.');
      showToast('Lỗi xử lý media — xem khung đỏ ở trên');
    } finally {
      window.clearInterval(timer);
      setUploading(false);
      setUploadProgressText('');
    }
  }

  // === REACTIONS WITH FLOATING BURST ANIMATION ===
  function triggerBurst(momentId, emoji) {
    const items = Array.from({ length: 5 }, (_, idx) => ({
      id: `${Date.now()}_${idx}_${Math.random()}`,
      emoji,
      left: `${18 + idx * 15 + Math.random() * 8}%`,
    }));
    setBursts((prev) => ({ ...prev, [momentId]: [...(prev[momentId] || []), ...items] }));
    setTimeout(() => {
      setBursts((prev) => ({
        ...prev,
        [momentId]: (prev[momentId] || []).filter((b) => !items.some((i) => i.id === b.id)),
      }));
    }, 1150);
  }

  async function handleReact(momentId, emoji, isLocketFeed) {
    triggerBurst(momentId, emoji);
    if (isLocketFeed) {
      const sess = await ensureFreshLocketSession();
      if (!sess) return;
      try {
        await api.locketReact({
          idToken: sess.idToken,
          momentUid: momentId,
          reaction: emoji,
          appCheckToken: sess.appCheckToken || undefined,
        });
      } catch (err) {
        showToast(err.message);
      }
    } else {
      try {
        const res = await api.reactMoment(momentId, emoji);
        setMoments((prev) =>
          prev.map((m) => (m.id === momentId ? { ...m, reactions: res.reactions } : m))
        );
      } catch (err) {
        showToast(err.message);
      }
    }
  }

  async function openMomentViews(moment) {
    setViewsSheetMoment(moment);
    const sess = await ensureFreshLocketSession();
    if (!sess) return;
    setViewsLoading(true);
    try {
      const res = await api.locketViews({
        idToken: sess.idToken,
        localId: sess.localId,
        momentUid: moment.id,
        appCheckToken: sess.appCheckToken || undefined,
      });
      setViewsCache((prev) => ({
        ...prev,
        [moment.id]: {
          count: res.count ?? (res.viewers?.length || 0),
          viewers: res.viewers || [],
          error: '',
        },
      }));
    } catch (err) {
      setViewsCache((prev) => ({
        ...prev,
        [moment.id]: {
          count: prev[moment.id]?.count || 0,
          viewers: prev[moment.id]?.viewers || [],
          error: err.message || 'Không tải được lượt xem.',
        },
      }));
    } finally {
      setViewsLoading(false);
    }
  }

  async function handleDeleteMoment(momentId, isLocketFeed) {
    if (isLocketFeed) {
      const sess = await ensureFreshLocketSession();
      if (!sess) return;
      try {
        await api.locketDelete({
          idToken: sess.idToken,
          momentUid: momentId,
          ownerUid: sess.localId,
          appCheckToken: sess.appCheckToken || undefined,
        });
        setLkFeed((prev) => prev.filter((m) => m.id !== momentId));
        showToast('Đã xóa khỏi Locket gốc.');
      } catch (err) {
        showToast(err.message);
      }
    } else {
      try {
        await api.deleteMoment(momentId);
        setMoments((prev) => prev.filter((m) => m.id !== momentId));
        showToast('Đã xóa bài.');
      } catch (err) {
        showToast(err.message);
      }
    }
  }

  async function copyText(key, text) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showToast('Đã copy!');
      setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      showToast('Hãy bôi đen copy thủ công.');
    }
  }

  // Derived active feed list
  const activeFeedItems = useMemo(() => {
    if (feedSource === 'locket' && locketSession) {
      if (selectedFriendUid === 'all') return lkFeed;
      return lkFeed.filter((m) => m.user === selectedFriendUid);
    }
    return moments;
  }, [feedSource, locketSession, lkFeed, moments, selectedFriendUid]);

  // Recap slideshow auto-advance
  useEffect(() => {
    if (!recapOpen) return;
    if (activeFeedItems.length === 0) {
      setRecapOpen(false);
      return;
    }
    const t = setTimeout(() => {
      setRecapIndex((i) => (i + 1 >= Math.min(activeFeedItems.length, 20) ? 0 : i + 1));
    }, 3200);
    return () => clearTimeout(t);
  }, [recapOpen, recapIndex, activeFeedItems.length]);

  // Auto-poll active chat thread every 5s & scroll to bottom on new messages
  useEffect(() => {
    if (view !== 'chat' || !activeChatPeer) return;
    const timer = window.setInterval(() => {
      loadChatThreadMessages(activeChatPeer, { silent: true });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [view, activeChatPeer?.uid, activeChatPeer?.conversationId]);

  useEffect(() => {
    if (view === 'chat' && activeChatPeer && chatMessages.length > 0) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [view, activeChatPeer?.uid, chatMessages.length]);

  // Jump directly to clicked tile when switching from Grid -> Feed
  useEffect(() => {
    if (view !== 'feed' || !focusMomentId) return;
    const raf = requestAnimationFrame(() => {
      const el = document.querySelector(`[data-moment-id="${CSS.escape(focusMomentId)}"]`);
      if (el) el.scrollIntoView({ behavior: 'instant', block: 'center' });
      setFocusMomentId('');
    });
    return () => cancelAnimationFrame(raf);
  }, [view, focusMomentId]);

  const renderInstallSheet = () => {
    if (!showInstallSheet) return null;
    const isIOS = installEnv.isIOS;
    const needExternalBrowser = installEnv.isInAppBrowser || (isIOS && !installEnv.isIOSSafari);
    return (
      <div className="sheet-backdrop" onClick={() => setShowInstallSheet(false)}>
        <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
          <div className="sheet-handle" />
          <div className="row-between">
            <div className="row" style={{ gap: 10 }}>
              <img src="/icon.svg" alt="" style={{ width: 36, height: 36, borderRadius: 10 }} />
              <span style={{ fontWeight: 800, fontSize: 16 }}>Thêm vào màn hình chính</span>
            </div>
            <button
              className="icon-btn"
              style={{ width: 34, height: 34 }}
              onClick={() => setShowInstallSheet(false)}
              aria-label="Đóng"
            >
              <X size={16} />
            </button>
          </div>

          {needExternalBrowser ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="install-step-card">
                <span className="install-step-num">1</span>
                <span>Mở link bằng {isIOS ? 'Safari' : 'Chrome'}</span>
              </div>
              <div className="install-step-card">
                <span className="install-step-num">2</span>
                <span>
                  {isIOS
                    ? 'Bấm Chia sẻ (□↑) → Thêm vào MH chính'
                    : 'Bấm ⋮ góc trên → Thêm vào MH chính'}
                </span>
              </div>
              <button
                className="locket-btn-pill"
                style={{ height: 46, fontSize: 14.5 }}
                onClick={() => copyText('appUrl', window.location.origin)}
              >
                <Copy size={15} /> Copy link mở bằng {isIOS ? 'Safari' : 'Chrome'}
              </button>
            </div>
          ) : isIOS ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="install-step-card">
                <span className="install-step-num">1</span>
                <span>
                  Bấm nút Chia sẻ <Share2 size={15} style={{ verticalAlign: -2, marginLeft: 4 }} /> ở thanh dưới Safari
                </span>
              </div>
              <div className="install-step-card">
                <span className="install-step-num">2</span>
                <span>Chọn “Thêm vào MH chính” → Thêm</span>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="install-step-card">
                <span className="install-step-num">1</span>
                <span>Bấm dấu ⋮ ở góc trên phải trình duyệt</span>
              </div>
              <div className="install-step-card">
                <span className="install-step-num">2</span>
                <span>Chọn “Cài đặt ứng dụng” hoặc “Thêm vào MH chính”</span>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  // === LOADING / AUTH ===
  if (!authReady) {
    return (
      <div className="auth-wrap" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <img src="/icon.svg" alt="Locket" className="locket-brand-mark" />
      </div>
    );
  }

  if (!me) {
    return (
      <div className="auth-wrap">
        {toast && <div className="toast">{toast}</div>}

        {loginScreen === 'welcome' && (
          <>
            <div className="locket-hero">
              <img src="/icon.svg" alt="Locket" className="locket-brand-mark" />
              <h1 style={{ margin: '8px 0 0', fontSize: 34, fontWeight: 900, letterSpacing: '-1px' }}>
                Locket
              </h1>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button className="locket-btn-pill" onClick={() => setLoginScreen('locket_email')}>
                Đăng nhập
                <ArrowRight size={18} />
              </button>
              {!installEnv.isStandalone && (
                <button
                  type="button"
                  className="install-pill-outline"
                  onClick={handleTriggerInstall}
                >
                  <Smartphone size={16} color="#ffb800" />
                  <span>Thêm vào màn hình chính</span>
                </button>
              )}
              <button className="locket-btn-ghost" onClick={() => setLoginScreen('local')}>
                Tài khoản khác
              </button>
            </div>
          </>
        )}

        {loginScreen === 'locket_email' && (
          <form
            style={{ display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-between' }}
            onSubmit={(e) => {
              e.preventDefault();
              if (lkEmail.trim()) setLoginScreen('locket_password');
            }}
          >
            <div>
              <button type="button" className="icon-btn" onClick={() => setLoginScreen('welcome')}>
                <ChevronLeft size={22} />
              </button>
            </div>
            <div className="locket-step-body">
              <h2 className="locket-step-title">Email</h2>
              <input
                className="locket-input"
                type="email"
                placeholder="Email Locket"
                value={lkEmail}
                onChange={(e) => setLkEmail(e.target.value)}
                autoFocus
                required
              />
              <button
                type="button"
                className="locket-btn-ghost"
                style={{ fontSize: 13, padding: 6 }}
                onClick={() => setLoginScreen('locket_token')}
              >
                Dùng Token
              </button>
            </div>
            <button className="locket-btn-pill" disabled={!lkEmail.trim()}>
              Tiếp tục
              <ArrowRight size={18} />
            </button>
          </form>
        )}

        {loginScreen === 'locket_password' && (
          <form
            style={{ display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-between' }}
            onSubmit={handleUnifiedLocketLogin}
          >
            <div>
              <button type="button" className="icon-btn" onClick={() => setLoginScreen('locket_email')}>
                <ChevronLeft size={22} />
              </button>
            </div>
            <div className="locket-step-body">
              <div style={{ textAlign: 'center' }}>
                <h2 className="locket-step-title">Mật khẩu</h2>
                <div style={{ color: '#8e8e9c', fontSize: 13, marginTop: 4 }}>{lkEmail}</div>
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  className="locket-input"
                  type={showPass ? 'text' : 'password'}
                  placeholder="Mật khẩu"
                  value={lkPassword}
                  onChange={(e) => setLkPassword(e.target.value)}
                  style={{ paddingRight: 48 }}
                  autoFocus
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  style={{
                    position: 'absolute',
                    right: 12,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'transparent',
                    border: 'none',
                    color: '#9898a6',
                    cursor: 'pointer',
                    padding: 6,
                  }}
                >
                  {showPass ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
              {showAdvancedKey && (
                <input
                  className="locket-input"
                  style={{ fontSize: 13, padding: '12px 14px' }}
                  placeholder="Firebase API Key"
                  value={lkApiKey}
                  onChange={(e) => setLkApiKey(e.target.value)}
                />
              )}
            </div>
            <button className="locket-btn-pill" disabled={authLoading || !lkPassword}>
              {authLoading ? 'Đang vào...' : 'Đăng nhập'}
            </button>
          </form>
        )}

        {loginScreen === 'locket_token' && (
          <form
            style={{ display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-between' }}
            onSubmit={handleUnifiedLocketLogin}
          >
            <div>
              <button type="button" className="icon-btn" onClick={() => setLoginScreen('locket_email')}>
                <ChevronLeft size={22} />
              </button>
            </div>
            <div className="locket-step-body">
              <h2 className="locket-step-title">Đăng nhập bằng Token</h2>
              <input
                className="locket-input"
                placeholder="Locket idToken"
                value={lkDirectToken}
                onChange={(e) => setLkDirectToken(e.target.value)}
                required
              />
              <input
                className="locket-input"
                placeholder="Locket UID (localId)"
                value={lkDirectUid}
                onChange={(e) => setLkDirectUid(e.target.value)}
                required
              />
            </div>
            <button
              className="locket-btn-pill"
              disabled={authLoading || !lkDirectToken.trim() || !lkDirectUid.trim()}
            >
              {authLoading ? 'Đang kết nối...' : 'Vào Locket Gold'}
            </button>
          </form>
        )}

        {loginScreen === 'local' && (
          <form
            style={{ display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-between', gap: 16 }}
            onSubmit={handleAuthSubmit}
          >
            <div>
              <button type="button" className="icon-btn" onClick={() => setLoginScreen('welcome')}>
                <ChevronLeft size={22} />
              </button>
            </div>
            <div className="locket-step-body">
              <h2 className="locket-step-title">
                {authMode === 'login' ? 'Tài khoản nội bộ' : 'Tạo nick mới'}
              </h2>
              <div className="row">
                <button
                  type="button"
                  className={`chip ${authMode === 'login' ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => setAuthMode('login')}
                >
                  Đăng nhập
                </button>
                <button
                  type="button"
                  className={`chip ${authMode === 'register' ? 'active' : ''}`}
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => setAuthMode('register')}
                >
                  Tạo tài khoản
                </button>
              </div>
              <input
                className="locket-input"
                placeholder="Username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
              {authMode === 'register' && (
                <>
                  <input
                    className="locket-input"
                    placeholder="Tên hiển thị"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                  <div className="chip-row">
                    {AVATAR_CHOICES.map((em) => (
                      <button
                        key={em}
                        type="button"
                        className={`chip ${avatarEmoji === em ? 'active' : ''}`}
                        onClick={() => setAvatarEmoji(em)}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <input
                className="locket-input"
                type="password"
                placeholder="Mật khẩu / PIN"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <button className="locket-btn-pill" disabled={authLoading}>
              <Sparkles size={18} />
              {authLoading ? 'Đang xử lý...' : 'Vào Locket Gold'}
            </button>
          </form>
        )}
        {renderInstallSheet()}
      </div>
    );
  }

  // === MAIN AUTHENTIC LOCKET GOLD APP ===
  const activeFilter = PRO_FILTERS.find((f) => f.id === filterId) || PRO_FILTERS[0];
  const latestThumb =
    (locketSession && lkFeed[0]?.thumbnailUrl) || moments[0]?.mediaUrl || '';
  const selectedFriendObj =
    selectedFriendUid === 'all'
      ? null
      : selectedFriendUid === locketSession?.localId
        ? { displayName: 'Của tôi' }
        : lkFriends.find((f) => f.uid === selectedFriendUid);
  const headerFriendsLabel = selectedFriendObj
    ? selectedFriendObj.displayName
    : locketSession
      ? lkFriends.length > 0
        ? `${lkFriends.length} bạn bè`
        : 'Bạn bè'
      : 'Locket';
  const filteredFriendsForSheet = lkFriends.filter((f) =>
    `${f.displayName} ${f.username}`.toLowerCase().includes(friendSearch.trim().toLowerCase())
  );
  const scriptableSnippet = widgetInfo
    ? buildScriptableCode(widgetInfo.jsonUrl, widgetInfo.appUrl)
    : '';
  const categoryPresets = NATIVE_OVERLAY_PRESETS.filter((p) => p.category === overlayCategory);
  const previewOverlayStyle = formatOverlayPillStyle(
    resolvedOverlay.colors,
    resolvedOverlay.text_color
  );

  const totalUnreadChats = lkConversations.reduce(
    (sum, c) => sum + (c.unreadCount > 0 ? c.unreadCount : !c.isRead ? 1 : 0),
    0
  );

  return (
    <div className="locket-shell">
      {toast && <div className="toast">{toast}</div>}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        style={{ display: 'none' }}
        onChange={handlePickGallery}
      />
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*"
        capture={facingMode === 'user' ? 'user' : 'environment'}
        style={{ display: 'none' }}
        onChange={handlePickGallery}
      />

      {/* === MINIMAL LOCKET TOP HEADER === */}
      <header className="locket-header">
        <button
          className="profile-ring-btn"
          onClick={() => setShowProfileSheet(true)}
          aria-label="Hồ sơ"
        >
          <div className="profile-ring-inner">
            {lkSelf?.profilePictureUrl ? (
              <img src={lkSelf.profilePictureUrl} alt="" />
            ) : (
              me.avatarEmoji
            )}
          </div>
        </button>

        <button
          className="friends-header-pill"
          onClick={() => setShowFriendsSheet(true)}
        >
          <Users size={15} color={activeTheme.accentLight} />
          <span>{headerFriendsLabel}</span>
          <ChevronDown size={14} color="#8e8e9c" />
        </button>

        {locketSession ? (
          <button
            className="icon-btn"
            style={{ position: 'relative' }}
            onClick={() => {
              if (view === 'chat') {
                setActiveChatPeer(null);
                setView('camera');
              } else {
                setActiveChatPeer(null);
                setView('chat');
                loadLocketConversations();
              }
            }}
            aria-label={view === 'chat' ? 'Camera' : 'Tin nhắn'}
          >
            {view === 'chat' ? <Camera size={19} /> : <MessageCircle size={19} />}
            {view !== 'chat' && totalUnreadChats > 0 && (
              <span className="chat-badge-dot">{totalUnreadChats > 9 ? '9+' : totalUnreadChats}</span>
            )}
          </button>
        ) : (
          <button
            className="icon-btn"
            onClick={() => setView((v) => (v === 'camera' ? 'grid' : 'camera'))}
            aria-label={view === 'camera' ? 'Lịch sử' : 'Camera'}
          >
            {view === 'camera' ? <Grid3X3 size={19} /> : <Camera size={19} />}
          </button>
        )}
      </header>

      <main className="stage-wrap">
        {!installEnv.isStandalone && !installBannerDismissed && view === 'camera' && !draft && (
          <div className="install-banner">
            <div className="row" style={{ gap: 8, minWidth: 0 }}>
              <img src="/icon.svg" alt="" style={{ width: 26, height: 26, borderRadius: 7 }} />
              <span style={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                Thêm ra màn hình chính
              </span>
            </div>
            <div className="row" style={{ gap: 6, flexShrink: 0 }}>
              <button
                className="btn-gold"
                style={{ width: 'auto', padding: '6px 13px', fontSize: 12.5, borderRadius: 999 }}
                onClick={handleTriggerInstall}
              >
                Cài app
              </button>
              <button
                className="icon-btn"
                style={{ width: 28, height: 28 }}
                onClick={dismissInstallBanner}
                aria-label="Ẩn"
              >
                <X size={13} />
              </button>
            </div>
          </div>
        )}

        {lastLocketError && (
          <div
            className="panel"
            style={{
              borderColor: 'rgba(255, 77, 79, 0.65)',
              background: 'rgba(56, 14, 16, 0.85)',
              gap: 8,
            }}
          >
            <div className="row-between">
              <span style={{ fontSize: 12, fontWeight: 800, color: '#ff7875' }}>
                Chi tiết lỗi Locket
              </span>
              <div className="row" style={{ gap: 6 }}>
                <button
                  className="btn-secondary"
                  style={{ padding: '4px 8px', fontSize: 11 }}
                  onClick={() => copyText('lkErr', lastLocketError)}
                >
                  <Copy size={12} /> Copy
                </button>
                <button
                  className="btn-secondary"
                  style={{ padding: '4px 8px', fontSize: 11 }}
                  onClick={() => setLastLocketError('')}
                >
                  <X size={12} />
                </button>
              </div>
            </div>
            <div className="code-box" style={{ fontSize: 11, color: '#ffd6d6' }}>
              {lastLocketError}
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* VIEW 1: CAMERA & MINIMAL STUDIO                              */}
        {/* ============================================================ */}
        {view === 'camera' && (
          <div
            className="view-animate"
            style={{ display: 'flex', flexDirection: 'column', gap: 14, flex: 1 }}
            onTouchStart={(e) => {
              if (!draft && e.touches.length === 1) swipeStartYRef.current = e.touches[0].clientY;
            }}
            onTouchEnd={(e) => {
              if (!draft && swipeStartYRef.current != null && e.changedTouches.length === 1) {
                const dy = swipeStartYRef.current - e.changedTouches[0].clientY;
                if (dy > 64) {
                  setView('feed');
                  if (locketSession && lkFeed.length === 0) syncLocketAll();
                }
              }
              swipeStartYRef.current = null;
            }}
          >
            <div className="squircle-outer">
              <div
                ref={frameBoxRef}
                className={`squircle-frame ${draft ? 'draggable' : ''} ${isDraggingFrame ? 'is-dragging' : ''}`}
                onPointerDown={handleFramePointerDown}
                onPointerMove={handleFramePointerMove}
                onPointerUp={handleFramePointerUp}
                onPointerCancel={handleFramePointerUp}
              >
                {shutterFlash && <div className="shutter-flash" />}
                {draft && <div className={`crop-grid ${isDraggingFrame ? 'visible' : ''}`} />}

                {!draft ? (
                  cameraError ? (
                    <div
                      style={{
                        width: '100%',
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: 24,
                        textAlign: 'center',
                        gap: 14,
                      }}
                    >
                      <Camera size={40} color={activeTheme.accent} />
                      <div style={{ color: '#9898a6', fontSize: 13.5 }}>
                        {cameraError}
                      </div>
                      <div className="row" style={{ gap: 10 }}>
                        <button
                          className="btn-secondary"
                          style={{ padding: '10px 16px' }}
                          onClick={() => startCamera(facingMode)}
                        >
                          Bật Camera
                        </button>
                        <button
                          className="btn-gold"
                          style={{ width: 'auto', padding: '10px 18px' }}
                          onClick={() => nativeCameraInputRef.current?.click()}
                        >
                          <Camera size={16} /> Chụp trực tiếp
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        onLoadedMetadata={() => setCameraReady(true)}
                        onPlaying={() => setCameraReady(true)}
                        className="squircle-media"
                        style={{
                          transform: `${facingMode === 'user' ? 'scaleX(-1) ' : ''}scale(${liveZoom})`,
                          filter: activeFilter.css,
                          transition: 'transform 0.15s ease',
                        }}
                      />
                      {!cameraReady && (
                        <button
                          type="button"
                          onClick={() => startCamera(facingMode)}
                          style={{
                            position: 'absolute',
                            inset: 0,
                            background: 'rgba(10,10,14,0.72)',
                            border: 'none',
                            color: '#e4e4ec',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 10,
                            cursor: 'pointer',
                            fontWeight: 700,
                            fontSize: 13.5,
                          }}
                        >
                          <Camera size={32} color={activeTheme.accent} />
                          <span>Chạm để bật Camera</span>
                        </button>
                      )}
                      <button
                        className="zoom-pill"
                        onClick={() => setLiveZoom((z) => (z === 1 ? 1.5 : z === 1.5 ? 2 : 1))}
                      >
                        {liveZoom}x
                      </button>
                      {isRecording && (
                        <div className="rec-pill">
                          <span className="rec-dot" />
                          <span>{formatTimeSec(recordSec)}</span>
                        </div>
                      )}
                    </>
                  )
                ) : (() => {
                  const posX = ((1 - panX) / 2) * 100;
                  const posY = ((1 - panY) / 2) * 100;
                  const mediaStyle =
                    fitMode === 'fit'
                      ? {
                          objectFit: 'contain',
                          filter: activeFilter.css,
                          transform: `translate(${panX * (zoom - 1) * 45}%, ${panY * (zoom - 1) * 45}%) scale(${zoom})`,
                          position: 'relative',
                          zIndex: 2,
                        }
                      : {
                          objectFit: 'cover',
                          objectPosition: `${posX}% ${posY}%`,
                          transformOrigin: `${posX}% ${posY}%`,
                          transform: `scale(${zoom})`,
                          filter: activeFilter.css,
                        };
                  return draft.type === 'video' ? (
                    <>
                      {fitMode === 'fit' && (
                        <video
                          src={draft.url}
                          autoPlay
                          loop
                          muted
                          playsInline
                          className="fit-backdrop"
                        />
                      )}
                      <video
                        ref={previewVideoRef}
                        src={draft.url}
                        autoPlay
                        loop
                        playsInline
                        onLoadedMetadata={handleDraftVideoLoaded}
                        onTimeUpdate={handleDraftVideoTimeUpdate}
                        className="squircle-media"
                        style={mediaStyle}
                      />
                    </>
                  ) : (
                    <>
                      {fitMode === 'fit' && <img src={draft.url} alt="" className="fit-backdrop" />}
                      <img
                        ref={previewImgRef}
                        src={draft.url}
                        alt="Preview"
                        draggable={false}
                        className="squircle-media"
                        style={mediaStyle}
                      />
                    </>
                  );
                })()}

                {/* LIVE NATIVE LOCKET OVERLAY PILL */}
                {draft && (resolvedOverlay.text || resolvedOverlay.icon) && (
                  <div className="overlay-caption" style={{ ...previewOverlayStyle, zIndex: 6 }}>
                    {resolvedOverlay.icon && <span>{resolvedOverlay.icon}</span>}
                    <span>{resolvedOverlay.text}</span>
                  </div>
                )}
              </div>
            </div>

            {!draft ? (
              <>
                <div className="camera-controls">
                  <button
                    className="action-circle"
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Thư viện"
                  >
                    <ImagePlus size={23} />
                  </button>

                  <button
                    className={`shutter-btn ${isRecording ? 'recording' : ''}`}
                    onPointerDown={handleShutterPointerDown}
                    onPointerUp={handleShutterPointerUp}
                    onPointerCancel={handleShutterPointerCancel}
                    aria-label="Chụp hoặc giữ quay"
                  >
                    <div className="shutter-ring-gap">
                      <div className="shutter-inner" />
                    </div>
                  </button>

                  <button
                    className="action-circle"
                    onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))}
                    aria-label="Đổi camera"
                  >
                    <SwitchCamera size={23} />
                  </button>
                </div>

                {/* Minimal Bottom History Pull */}
                <button
                  className="history-pull-btn"
                  onClick={() => {
                    setView('feed');
                    if (locketSession && lkFeed.length === 0) syncLocketAll();
                  }}
                >
                  <div className="history-mini-stack">
                    {latestThumb ? (
                      <img src={latestThumb} alt="" className="history-mini-thumb" />
                    ) : (
                      <Heart size={16} color={activeTheme.accent} />
                    )}
                    <span>Lịch sử</span>
                  </div>
                  <ChevronDown size={16} color="#6e6e7a" />
                </button>
              </>
            ) : (
              <>
                {/* === MINIMAL STUDIO DECK === */}
                <div className="studio-deck">
                  <div className="mode-tabs">
                    <button
                      type="button"
                      className={`mode-tab ${studioTab === 'caption' ? 'active' : ''}`}
                      onClick={() => setStudioTab('caption')}
                    >
                      Aa
                    </button>
                    <button
                      type="button"
                      className={`mode-tab ${studioTab === 'frame' ? 'active' : ''}`}
                      onClick={() => setStudioTab('frame')}
                    >
                      {draft.type === 'video' ? 'Cắt' : 'Khung'}
                    </button>
                    <button
                      type="button"
                      className={`mode-tab ${studioTab === 'color' ? 'active' : ''}`}
                      onClick={() => {
                        setStudioTab('color');
                        setSelectedPresetKey('standard_custom_color');
                      }}
                    >
                      Màu
                    </button>
                  </div>

                  {studioTab === 'caption' && (
                    <>
                      <input
                        className="input"
                        placeholder="Thêm tin nhắn..."
                        value={caption}
                        onChange={(e) => setCaption(e.target.value)}
                        maxLength={120}
                      />

                      <div className="chip-row">
                        {OVERLAY_CATEGORIES.map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            className={`chip ${overlayCategory === cat.id ? 'active' : ''}`}
                            onClick={() => setOverlayCategory(cat.id)}
                          >
                            {cat.label}
                          </button>
                        ))}
                      </div>

                      <div className="chip-row">
                        {categoryPresets.map((p) => {
                          const pillStyle = formatOverlayPillStyle(p.colors, p.text_color);
                          return (
                            <button
                              key={p.key}
                              type="button"
                              className={`preset-pill-btn ${selectedPresetKey === p.key ? 'selected' : ''}`}
                              style={pillStyle}
                              onClick={() => handleSelectPreset(p)}
                            >
                              {p.icon && <span>{p.icon}</span>}
                              <span>{p.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}

                  {studioTab === 'frame' && (
                    <>
                      {draft.type === 'video' && videoDuration > 0.5 && (
                        <div className="trimmer-box">
                          <div className="row-between">
                            <span style={{ fontSize: 12, color: '#9898a6', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                              <Scissors size={12} color={activeTheme.accent} />
                              {formatTimeSec(trimStart)} – {formatTimeSec(trimEnd)}
                            </span>
                            <span style={{ fontSize: 12, fontWeight: 800, color: activeTheme.accentLight }}>
                              {(trimEnd - trimStart).toFixed(1)}s
                            </span>
                          </div>

                          <div className="trimmer-track">
                            <div
                              className="trimmer-active"
                              style={{
                                left: `${(trimStart / videoDuration) * 100}%`,
                                width: `${Math.max(2, ((trimEnd - trimStart) / videoDuration) * 100)}%`,
                              }}
                            />
                            <div
                              className="trimmer-playhead"
                              style={{ left: `${Math.min(99, (videoCurTime / videoDuration) * 100)}%` }}
                            />
                          </div>

                          <div className="row" style={{ gap: 10 }}>
                            <input
                              type="range"
                              min="0"
                              max={Math.max(0, videoDuration - 0.5)}
                              step="0.1"
                              value={trimStart}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                const nextStart = Math.min(v, trimEnd - 0.5);
                                setTrimStart(Math.max(0, nextStart));
                                seekDraftVideo(Math.max(0, nextStart));
                              }}
                              style={{ flex: 1, accentColor: activeTheme.accent }}
                            />
                            <input
                              type="range"
                              min="0.5"
                              max={videoDuration}
                              step="0.1"
                              value={trimEnd}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                const nextEnd = Math.max(v, trimStart + 0.5);
                                setTrimEnd(Math.min(videoDuration, nextEnd));
                                seekDraftVideo(Math.max(trimStart, nextEnd - 0.8));
                              }}
                              style={{ flex: 1, accentColor: activeTheme.accent }}
                            />
                          </div>

                          <div className="chip-row">
                            <button
                              type="button"
                              className="chip"
                              onClick={() => {
                                setTrimStart(0);
                                setTrimEnd(videoDuration);
                                seekDraftVideo(0);
                              }}
                            >
                              Full
                            </button>
                            {[5, 10, 15].map(
                              (sec) =>
                                videoDuration > sec && (
                                  <button
                                    key={sec}
                                    type="button"
                                    className="chip"
                                    onClick={() => {
                                      const end = Math.min(videoDuration, trimStart + sec);
                                      setTrimEnd(end);
                                      seekDraftVideo(trimStart);
                                    }}
                                  >
                                    {sec}s
                                  </button>
                                )
                            )}
                          </div>
                        </div>
                      )}

                      <div className="row-between">
                        <div className="row" style={{ gap: 6 }}>
                          <button
                            type="button"
                            className={`chip ${fitMode === 'fill' ? 'active' : ''}`}
                            onClick={() => setFitMode('fill')}
                          >
                            <Maximize2 size={13} /> Fill
                          </button>
                          <button
                            type="button"
                            className={`chip ${fitMode === 'fit' ? 'active' : ''}`}
                            onClick={() => {
                              setFitMode('fit');
                              setPanX(0);
                              setPanY(0);
                              setZoom(1);
                            }}
                          >
                            <Minimize2 size={13} /> Fit
                          </button>
                          {draft.type === 'image' && (
                            <button
                              type="button"
                              className={`chip ${bakeOverlays ? 'active' : ''}`}
                              onClick={() => setBakeOverlays((v) => !v)}
                            >
                              In chữ
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '6px 9px' }}
                          onClick={resetFraming}
                          aria-label="Đặt lại"
                        >
                          <RotateCcw size={13} />
                        </button>
                      </div>

                      <div className="row" style={{ gap: 10 }}>
                        <input
                          type="range"
                          min="1"
                          max="3"
                          step="0.05"
                          value={zoom}
                          onChange={(e) => setZoom(Number(e.target.value))}
                          style={{ flex: 1, accentColor: activeTheme.accent }}
                        />
                        <span style={{ fontSize: 12, color: activeTheme.accentLight, fontWeight: 800, minWidth: 34, textAlign: 'right' }}>
                          {zoom.toFixed(1)}x
                        </span>
                      </div>

                      {draft.type === 'image' && (
                        <div className="chip-row">
                          {PRO_FILTERS.map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              className={`chip ${filterId === f.id ? 'active' : ''}`}
                              onClick={() => setFilterId(f.id)}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}

                  {studioTab === 'color' && (
                    <>
                      <input
                        className="input"
                        placeholder="Thêm tin nhắn..."
                        value={caption}
                        onChange={(e) => setCaption(e.target.value)}
                        maxLength={120}
                      />
                      <div className="row-between">
                        <div className="row" style={{ gap: 8 }}>
                          <input
                            type="color"
                            value={customColor1}
                            onChange={(e) => setCustomColor1(e.target.value)}
                            className="color-dot-input"
                            aria-label="Màu 1"
                          />
                          <input
                            type="color"
                            value={customColor2}
                            onChange={(e) => setCustomColor2(e.target.value)}
                            className="color-dot-input"
                            aria-label="Màu 2"
                          />
                          <input
                            type="color"
                            value={customTextColor}
                            onChange={(e) => setCustomTextColor(e.target.value)}
                            className="color-dot-input"
                            aria-label="Màu chữ"
                          />
                          <input
                            className="input"
                            style={{ width: 44, textAlign: 'center', padding: '6px 4px' }}
                            value={customIcon}
                            onChange={(e) => setCustomIcon(e.target.value.slice(0, 4))}
                            placeholder="✨"
                          />
                        </div>
                        <button
                          type="button"
                          className={`chip ${isPrivatePost ? 'active' : ''}`}
                          onClick={() => setIsPrivatePost((v) => !v)}
                        >
                          <Lock size={12} /> Riêng tư
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {/* === EXACT LOCKET RECIPIENT AVATARS STRIP === */}
                {locketSession && syncToLocket && !isPrivatePost && (
                  <div className="recipient-strip">
                    <button
                      type="button"
                      className={`recipient-item ${lkSelectedRecipients.includes('all') ? 'selected' : ''}`}
                      onClick={() => toggleLkRecipient('all')}
                    >
                      <div className="recipient-ring">
                        <div className="recipient-inner">
                          <Users size={19} />
                        </div>
                      </div>
                      <span className="recipient-name">Tất cả</span>
                    </button>
                    {lkFriends.map((f) => {
                      const sel = lkSelectedRecipients.includes(f.uid);
                      return (
                        <button
                          key={f.uid}
                          type="button"
                          className={`recipient-item ${sel ? 'selected' : ''}`}
                          onClick={() => toggleLkRecipient(f.uid)}
                        >
                          <div className="recipient-ring">
                            <div className="recipient-inner">
                              {f.profilePictureUrl ? (
                                <img src={f.profilePictureUrl} alt={f.displayName} />
                              ) : (
                                f.displayName.slice(0, 1).toUpperCase()
                              )}
                            </div>
                          </div>
                          <span className="recipient-name">{f.firstName || f.displayName}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {uploading && uploadProgressText && (
                  <div
                    style={{
                      textAlign: 'center',
                      fontSize: 12.5,
                      fontWeight: 800,
                      color: activeTheme.accentLight,
                      padding: '4px 0',
                    }}
                  >
                    ⏳ {uploadProgressText}
                  </div>
                )}

                {/* === EXACT LOCKET POST ACTION ROW: X · SEND · SHARE === */}
                <div className="camera-controls" style={{ paddingTop: 4 }}>
                  <button className="action-circle" onClick={clearDraft} title="Hủy ảnh">
                    <X size={24} />
                  </button>
                  <button
                    className="send-circle-btn"
                    disabled={uploading}
                    onClick={handlePublishMoment}
                    title="Gửi lên Locket"
                  >
                    {uploading ? (
                      <RefreshCw size={28} />
                    ) : (
                      <Send size={30} style={{ transform: 'translate(-1px, 1px)' }} />
                    )}
                  </button>
                  <button
                    className="action-circle"
                    onClick={handleSaveOrShareDraft}
                    title="Lưu / Share ảnh"
                  >
                    <Share2 size={22} />
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* VIEW 2: MINIMAL LOCKET VERTICAL FEED                         */}
        {/* ============================================================ */}
        {view === 'feed' && (
          <div className="view-animate" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {(selectedFriendUid !== 'all' || (!locketSession && moments.length > 0)) && (
              <div className="row-between">
                <div className="chip-row" style={{ flex: 1 }}>
                  {selectedFriendUid !== 'all' && (
                    <button className="chip active" onClick={() => setSelectedFriendUid('all')}>
                      {selectedFriendObj?.displayName} ✕
                    </button>
                  )}
                </div>
                <button
                  className="icon-btn"
                  style={{ width: 34, height: 34 }}
                  onClick={() => (feedSource === 'locket' ? syncLocketAll() : loadMoments())}
                  aria-label="Tải lại"
                >
                  <RefreshCw size={14} />
                </button>
              </div>
            )}

            {lkFeedLoading && activeFeedItems.length === 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="skeleton-card" />
              </div>
            ) : activeFeedItems.length === 0 ? (
              <div className="panel" style={{ textAlign: 'center', padding: 28, gap: 14 }}>
                <div style={{ color: '#8e8e9c', fontWeight: 700, fontSize: 14 }}>Chưa có ảnh</div>
                <div className="row" style={{ justifyContent: 'center', gap: 10 }}>
                  {locketSession && (
                    <button className="btn-secondary" onClick={() => syncLocketAll()}>
                      <RefreshCw size={14} /> Tải lại
                    </button>
                  )}
                  <button className="btn-gold" style={{ width: 'auto', padding: '10px 18px' }} onClick={() => setView('camera')}>
                    <Camera size={16} /> Chụp
                  </button>
                </div>
              </div>
            ) : (
              <div className="feed-list">
                {activeFeedItems.map((m) => {
                  const isLk = feedSource === 'locket' && Boolean(locketSession);
                  const imgSrc = isLk ? m.thumbnailUrl : m.mediaUrl;
                  const vidSrc = isLk ? m.videoUrl : m.mediaType === 'video' ? m.mediaUrl : '';
                  const pillStyle = formatOverlayPillStyle(m.overlayColors, m.overlayTextColor);
                  const itemBursts = bursts[m.id] || [];

                  return (
                    <article key={m.id} data-moment-id={m.id} className="moment-card">
                      <div className="squircle-outer" style={{ padding: 2 }}>
                        <div className="squircle-frame">
                          {vidSrc ? (
                            <video
                              src={vidSrc}
                              poster={imgSrc}
                              controls
                              playsInline
                              className="squircle-media"
                            />
                          ) : (
                            <img src={imgSrc} alt={m.caption || 'Locket'} className="squircle-media" loading="lazy" />
                          )}

                          {(m.caption || m.overlayIcon) && (
                            <div className="overlay-caption" style={pillStyle}>
                              {m.overlayIcon && <span>{m.overlayIcon}</span>}
                              <span>{m.caption}</span>
                            </div>
                          )}

                          {itemBursts.length > 0 && (
                            <div className="burst-layer">
                              {itemBursts.map((b) => (
                                <span
                                  key={b.id}
                                  className="burst-emoji"
                                  style={{ left: b.left }}
                                >
                                  {b.emoji}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="moment-author-center">
                        <span className="avatar-circle">
                          {m.authorAvatarUrl ? (
                            <img src={m.authorAvatarUrl} alt={m.authorName} />
                          ) : (
                            m.authorAvatar || '💛'
                          )}
                        </span>
                        <span style={{ fontWeight: 700, fontSize: 14.5 }}>{m.authorName}</span>
                        <span style={{ color: '#7a7a88', fontSize: 13, fontWeight: 600 }}>
                          {formatRelativeTime(m.createdAt)}
                        </span>
                      </div>

                      {isLk && !m.isOwner ? (
                        <form
                          className="photo-reply-bar"
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleReplyToMoment(m);
                          }}
                        >
                          <input
                            className="photo-reply-input"
                            placeholder="Gửi tin nhắn..."
                            value={momentReplyText[m.id] || ''}
                            onChange={(e) =>
                              setMomentReplyText((prev) => ({ ...prev, [m.id]: e.target.value }))
                            }
                            maxLength={240}
                          />
                          {(momentReplyText[m.id] || '').trim() ? (
                            <button
                              type="submit"
                              className="reply-send-btn"
                              disabled={Boolean(momentReplySending[m.id])}
                              aria-label="Gửi"
                            >
                              <Send size={14} />
                            </button>
                          ) : (
                            <div className="row" style={{ gap: 0 }}>
                              {['💛', '🔥', '😂'].map((em) => (
                                <button
                                  key={em}
                                  type="button"
                                  className="react-btn"
                                  style={{ fontSize: 19, padding: '3px 5px' }}
                                  onClick={() => handleReact(m.id, em, true)}
                                >
                                  {em}
                                </button>
                              ))}
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ width: 32, height: 32, marginLeft: 2 }}
                                onClick={() =>
                                  openChatWithPeer({
                                    uid: m.user,
                                    name: m.authorName,
                                    avatarUrl: m.authorAvatarUrl,
                                  })
                                }
                                aria-label="Mở chat"
                              >
                                <MessageCircle size={14} color={activeTheme.accentLight} />
                              </button>
                              <a
                                href={vidSrc || imgSrc}
                                target="_blank"
                                rel="noreferrer"
                                className="icon-btn"
                                style={{ width: 32, height: 32, marginLeft: 4 }}
                                aria-label="Tải về"
                              >
                                <Download size={14} />
                              </a>
                            </div>
                          )}
                        </form>
                      ) : (
                        <div className="react-bar">
                          <div className="row" style={{ gap: 2 }}>
                            {QUICK_REACTIONS.map((em) => (
                              <button
                                key={em}
                                className="react-btn"
                                onClick={() => handleReact(m.id, em, isLk)}
                              >
                                {em}
                              </button>
                            ))}
                          </div>
                          <div className="row" style={{ gap: 6 }}>
                            {isLk && m.isOwner && (
                              <button
                                className="icon-btn"
                                style={{
                                  width: viewsCache[m.id]?.count ? 'auto' : 32,
                                  height: 32,
                                  padding: viewsCache[m.id]?.count ? '0 10px' : 0,
                                  gap: 5,
                                  fontSize: 12,
                                  fontWeight: 800,
                                }}
                                onClick={() => openMomentViews(m)}
                                aria-label="Người xem"
                              >
                                <Eye size={14} color={activeTheme.accentLight} />
                                {viewsCache[m.id]?.count > 0 && <span>{viewsCache[m.id].count}</span>}
                              </button>
                            )}
                            <a
                              href={vidSrc || imgSrc}
                              target="_blank"
                              rel="noreferrer"
                              className="icon-btn"
                              style={{ width: 32, height: 32 }}
                              aria-label="Tải về"
                            >
                              <Download size={14} />
                            </a>
                            {m.isOwner && (
                              <button
                                className="icon-btn"
                                style={{ width: 32, height: 32 }}
                                onClick={() => handleDeleteMoment(m.id, isLk)}
                                aria-label="Xóa"
                              >
                                <Trash2 size={14} color="#ff5c5c" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}

                {feedSource === 'locket' && lkHasMore && (
                  <button
                    className="btn-secondary"
                    style={{ width: '100%' }}
                    disabled={lkFeedLoading}
                    onClick={() =>
                      loadLocketFeed(null, {
                        append: true,
                        targetUid: selectedFriendUid,
                        limit: 45,
                      })
                    }
                  >
                    {lkFeedLoading ? 'Đang tải...' : 'Tải thêm'}
                  </button>
                )}
              </div>
            )}

            <div className="feed-dock">
              <button
                className="icon-btn"
                onClick={() => setView('grid')}
                aria-label="Lưới"
              >
                <Grid3X3 size={19} />
              </button>
              <button
                className="mini-shutter"
                onClick={() => setView('camera')}
                aria-label="Camera"
              >
                <div className="mini-shutter-core" />
              </button>
              <button
                className="icon-btn"
                onClick={() => {
                  if (activeFeedItems.length > 0) {
                    setRecapIndex(0);
                    setRecapOpen(true);
                  }
                }}
                aria-label="Recap"
              >
                <Play size={18} color={activeTheme.accentLight} />
              </button>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* VIEW 3: MINIMAL HISTORY GRID                                 */}
        {/* ============================================================ */}
        {view === 'grid' && (
          <div className="view-animate" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="row-between">
              <span style={{ fontSize: 13, color: '#8e8e9c', fontWeight: 700 }}>
                {activeFeedItems.length} ảnh{selectedFriendObj ? ` · ${selectedFriendObj.displayName}` : ''}
              </span>
              <div className="row" style={{ gap: 8 }}>
                {locketSession && moments.length > 0 && (
                  <button
                    className="chip"
                    style={{ padding: '5px 10px', fontSize: 11.5 }}
                    onClick={() => setFeedSource((s) => (s === 'locket' ? 'pwa' : 'locket'))}
                  >
                    {feedSource === 'locket' ? 'Locket' : 'Kho PWA'}
                  </button>
                )}
                <button
                  className="icon-btn"
                  style={{ width: 34, height: 34 }}
                  onClick={() => {
                    if (activeFeedItems.length > 0) {
                      setRecapIndex(0);
                      setRecapOpen(true);
                    }
                  }}
                  aria-label="Recap"
                >
                  <Film size={15} color={activeTheme.accentLight} />
                </button>
              </div>
            </div>

            {lkFeedLoading && activeFeedItems.length === 0 ? (
              <div className="history-grid">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div key={idx} className="grid-tile skeleton-tile" />
                ))}
              </div>
            ) : (
              <div className="history-grid" style={{ paddingBottom: lkHasMore ? 12 : 92 }}>
                {activeFeedItems.map((m) => {
                  const isLk = feedSource === 'locket' && Boolean(locketSession);
                  const thumb = isLk ? m.thumbnailUrl : m.mediaUrl;
                  return (
                    <div
                      key={m.id}
                      className="grid-tile"
                      onClick={() => {
                        setFocusMomentId(m.id);
                        setView('feed');
                      }}
                    >
                      <img src={thumb} alt="" loading="lazy" />
                      {(m.videoUrl || m.mediaType === 'video') && (
                        <div className="grid-play-badge">
                          <Play size={10} fill="#fff" color="#fff" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {feedSource === 'locket' && lkHasMore && (
              <button
                className="btn-secondary"
                style={{ width: '100%', marginBottom: 92 }}
                disabled={lkFeedLoading}
                onClick={() =>
                  loadLocketFeed(null, {
                    append: true,
                    targetUid: selectedFriendUid,
                    limit: 45,
                  })
                }
              >
                {lkFeedLoading ? 'Đang tải...' : 'Tải thêm'}
              </button>
            )}

            <div className="feed-dock">
              <button className="icon-btn" onClick={() => setView('feed')} aria-label="Stream">
                <Layers size={19} />
              </button>
              <button className="mini-shutter" onClick={() => setView('camera')} aria-label="Camera">
                <div className="mini-shutter-core" />
              </button>
              <button
                className="icon-btn"
                onClick={() => syncLocketAll()}
                aria-label="Đồng bộ"
              >
                <RefreshCw size={18} />
              </button>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* VIEW 4: MINIMAL LOCKET CHAT (INBOX & LIVE THREAD)            */}
        {/* ============================================================ */}
        {view === 'chat' && (
          <div className="view-animate chat-screen">
            {!activeChatPeer ? (
              <>
                <div className="row-between">
                  <span style={{ fontWeight: 800, fontSize: 18 }}>Tin nhắn</span>
                  <button
                    className="icon-btn"
                    style={{ width: 34, height: 34 }}
                    disabled={lkChatLoading}
                    onClick={() => loadLocketConversations()}
                    aria-label="Tải lại"
                  >
                    <RefreshCw size={14} />
                  </button>
                </div>

                {lkFriends.length > 0 && (
                  <div className="recipient-strip">
                    {lkFriends.map((f) => (
                      <button
                        key={f.uid}
                        type="button"
                        className="recipient-item"
                        onClick={() =>
                          openChatWithPeer({
                            uid: f.uid,
                            name: f.displayName,
                            avatarUrl: f.profilePictureUrl,
                          })
                        }
                      >
                        <div className="recipient-ring">
                          <div className="recipient-inner">
                            {f.profilePictureUrl ? (
                              <img src={f.profilePictureUrl} alt={f.displayName} />
                            ) : (
                              f.displayName.slice(0, 1).toUpperCase()
                            )}
                          </div>
                        </div>
                        <span className="recipient-name">{f.firstName || f.displayName}</span>
                      </button>
                    ))}
                  </div>
                )}

                {lkChatLoading && lkConversations.length === 0 ? (
                  <div style={{ padding: '28px 0', textAlign: 'center', color: '#8e8e9c', fontSize: 13 }}>
                    Đang tải...
                  </div>
                ) : lkConversations.length === 0 ? (
                  <div className="panel" style={{ textAlign: 'center', padding: 26, color: '#8e8e9c', fontSize: 13.5 }}>
                    Chưa có tin nhắn
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingBottom: 24 }}>
                    {lkConversations.map((c) => {
                      const hasUnread = c.unreadCount > 0 || !c.isRead;
                      const preview = c.latestMessage?.text
                        ? c.latestMessage.text
                        : c.latestMessage?.thumbnailUrl || c.latestMessage?.replyMoment
                          ? 'Đã trả lời ảnh'
                          : '';
                      return (
                        <div
                          key={c.conversationId}
                          className="friend-list-row"
                          onClick={() =>
                            openChatWithPeer({
                              uid: c.peerUid,
                              name: c.peerName,
                              avatarUrl: c.peerAvatarUrl,
                              conversationId: c.conversationId,
                            })
                          }
                        >
                          <div className="row" style={{ minWidth: 0, flex: 1 }}>
                            <span className="avatar-circle" style={{ width: 42, height: 42 }}>
                              {c.peerAvatarUrl ? (
                                <img src={c.peerAvatarUrl} alt={c.peerName} />
                              ) : (
                                c.peerName.slice(0, 1).toUpperCase()
                              )}
                            </span>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div className="row-between" style={{ gap: 6 }}>
                                <span style={{ fontWeight: hasUnread ? 800 : 700, fontSize: 14.5 }}>
                                  {c.peerName}
                                </span>
                                {c.latestMessage?.createdAt && (
                                  <span style={{ fontSize: 11.5, color: '#7a7a88', flexShrink: 0 }}>
                                    {formatRelativeTime(c.latestMessage.createdAt)}
                                  </span>
                                )}
                              </div>
                              {preview && (
                                <div
                                  style={{
                                    fontSize: 12.5,
                                    color: hasUnread ? '#f2f2f7' : '#8e8e9c',
                                    fontWeight: hasUnread ? 700 : 500,
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                    marginTop: 2,
                                  }}
                                >
                                  {c.latestMessage?.sender === locketSession?.localId ? 'Bạn: ' : ''}
                                  {preview}
                                </div>
                              )}
                            </div>
                          </div>
                          {hasUnread && <span className="chat-unread-dot" />}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="row-between">
                  <div className="row" style={{ gap: 10 }}>
                    <button
                      className="icon-btn"
                      style={{ width: 34, height: 34 }}
                      onClick={() => setActiveChatPeer(null)}
                      aria-label="Quay lại"
                    >
                      <ChevronLeft size={18} />
                    </button>
                    <span className="avatar-circle" style={{ width: 34, height: 34 }}>
                      {activeChatPeer.avatarUrl ? (
                        <img src={activeChatPeer.avatarUrl} alt="" />
                      ) : (
                        activeChatPeer.name.slice(0, 1).toUpperCase()
                      )}
                    </span>
                    <span style={{ fontWeight: 800, fontSize: 15.5 }}>{activeChatPeer.name}</span>
                  </div>
                  <button
                    className="icon-btn"
                    style={{ width: 34, height: 34 }}
                    onClick={() => loadChatThreadMessages(activeChatPeer)}
                    aria-label="Tải lại"
                  >
                    <RefreshCw size={14} />
                  </button>
                </div>

                <div className="chat-thread-list">
                  {chatMsgLoading && chatMessages.length === 0 ? (
                    <div style={{ padding: '28px 0', textAlign: 'center', color: '#8e8e9c', fontSize: 13 }}>
                      Đang tải...
                    </div>
                  ) : chatMessages.length === 0 ? (
                    <div style={{ padding: '32px 0', textAlign: 'center', color: '#7a7a88', fontSize: 13 }}>
                      Bắt đầu cuộc trò chuyện
                    </div>
                  ) : (
                    chatMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`chat-bubble-row ${msg.isMe ? 'me' : 'peer'}`}
                      >
                        {msg.thumbnailUrl && (
                          <img
                            src={msg.thumbnailUrl}
                            alt=""
                            className="chat-moment-thumb"
                            loading="lazy"
                          />
                        )}
                        {msg.text && <div className="chat-bubble">{msg.text}</div>}
                        <div className="row" style={{ gap: 6 }}>
                          {msg.createdAt && (
                            <span className="chat-meta-time">
                              {formatExactViewTime(msg.createdAt)}
                            </span>
                          )}
                          {Array.isArray(msg.reactions) && msg.reactions.length > 0 && (
                            <span style={{ fontSize: 13 }}>
                              {msg.reactions.map((r) => r.emoji).join('')}
                            </span>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                  <div ref={chatEndRef} />
                </div>

                <form className="chat-composer" onSubmit={handleSendDirectChat}>
                  <input
                    className="photo-reply-input"
                    placeholder="Nhắn tin..."
                    value={chatDraft}
                    onChange={(e) => setChatDraft(e.target.value)}
                    maxLength={400}
                  />
                  <button
                    type="submit"
                    className="reply-send-btn"
                    disabled={!chatDraft.trim() || chatSending}
                    aria-label="Gửi"
                  >
                    <Send size={15} />
                  </button>
                </form>
              </>
            )}
          </div>
        )}
      </main>

      {/* ============================================================ */}
      {/* FULLSCREEN LOCKET GOLD RECAP SLIDESHOW                       */}
      {/* ============================================================ */}
      {recapOpen && activeFeedItems[recapIndex] && (() => {
        const cur = activeFeedItems[recapIndex];
        const isLk = feedSource === 'locket' && Boolean(locketSession);
        const total = Math.min(activeFeedItems.length, 20);
        const pillStyle = formatOverlayPillStyle(cur.overlayColors, cur.overlayTextColor);
        return (
          <div className="recap-backdrop" onClick={() => setRecapIndex((i) => (i + 1) % total)}>
            <div style={{ width: '100%', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="recap-bars">
                {Array.from({ length: total }).map((_, idx) => (
                  <div key={idx} className="recap-bar">
                    <div
                      className="recap-bar-fill"
                      style={{ width: idx < recapIndex ? '100%' : idx === recapIndex ? '100%' : '0%' }}
                    />
                  </div>
                ))}
              </div>
              <div className="row-between">
                <div className="row">
                  <Crown size={17} color="#FFB800" />
                  <span style={{ fontWeight: 800, fontSize: 14 }}>
                    Locket Gold Recap ({recapIndex + 1}/{total})
                  </span>
                </div>
                <button
                  className="icon-btn"
                  style={{ width: 36, height: 36 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setRecapOpen(false);
                  }}
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="squircle-outer" style={{ maxWidth: 410 }}>
              <div className="squircle-frame">
                <img
                  src={isLk ? cur.thumbnailUrl : cur.mediaUrl}
                  alt=""
                  className="squircle-media"
                />
                {(cur.caption || cur.overlayIcon) && (
                  <div className="overlay-caption" style={pillStyle}>
                    {cur.overlayIcon && <span>{cur.overlayIcon}</span>}
                    <span>{cur.caption}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="moment-author-center">
              <span className="avatar-circle">
                {cur.authorAvatarUrl ? <img src={cur.authorAvatarUrl} alt="" /> : '💛'}
              </span>
              <span style={{ fontWeight: 800 }}>{cur.authorName}</span>
              <span style={{ color: '#9898a6', fontSize: 13 }}>
                {formatRelativeTime(cur.createdAt)}
              </span>
            </div>
          </div>
        );
      })()}

      {/* ============================================================ */}
      {/* BOTTOM SHEET: MOMENT VIEWERS + EXACT TIMESTAMPS              */}
      {/* ============================================================ */}
      {viewsSheetMoment && (() => {
        const info = viewsCache[viewsSheetMoment.id] || { count: 0, viewers: [], error: '' };
        return (
          <div className="sheet-backdrop" onClick={() => setViewsSheetMoment(null)}>
            <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
              <div className="sheet-handle" />
              <div className="row-between">
                <div className="row" style={{ gap: 8 }}>
                  <Eye size={17} color={activeTheme.accentLight} />
                  <span style={{ fontWeight: 800, fontSize: 16 }}>
                    Người xem{info.count > 0 ? ` (${info.count})` : ''}
                  </span>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <button
                    className="icon-btn"
                    style={{ width: 34, height: 34 }}
                    disabled={viewsLoading}
                    onClick={() => openMomentViews(viewsSheetMoment)}
                    aria-label="Tải lại"
                  >
                    <RefreshCw size={14} />
                  </button>
                  <button
                    className="icon-btn"
                    style={{ width: 34, height: 34 }}
                    onClick={() => setViewsSheetMoment(null)}
                    aria-label="Đóng"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {viewsLoading && info.viewers.length === 0 ? (
                <div style={{ padding: '24px 0', textAlign: 'center', color: '#8e8e9c', fontSize: 13 }}>
                  Đang tải...
                </div>
              ) : info.error ? (
                <div className="panel" style={{ textAlign: 'center', color: '#ff8a8a', fontSize: 13 }}>
                  {info.error}
                </div>
              ) : info.viewers.length === 0 ? (
                <div style={{ padding: '24px 0', textAlign: 'center', color: '#8e8e9c', fontSize: 13.5 }}>
                  Chưa có ai xem
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {info.viewers.map((v) => (
                    <div key={v.uid} className="friend-list-row" style={{ cursor: 'default' }}>
                      <div className="row">
                        <span className="avatar-circle">
                          {v.profilePictureUrl ? (
                            <img src={v.profilePictureUrl} alt={v.displayName} />
                          ) : (
                            v.displayName.slice(0, 1).toUpperCase()
                          )}
                        </span>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>{v.displayName}</div>
                          <div style={{ fontSize: 12, color: '#8e8e9c' }}>
                            {formatExactViewTime(v.viewedAt)}
                          </div>
                        </div>
                      </div>
                      {Array.isArray(v.reactions) && v.reactions.length > 0 && (
                        <span style={{ fontSize: 18, letterSpacing: 2 }}>
                          {v.reactions.join('')}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* ============================================================ */}
      {/* BOTTOM SHEET: FRIENDS                                        */}
      {/* ============================================================ */}
      {showFriendsSheet && (
        <div className="sheet-backdrop" onClick={() => setShowFriendsSheet(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="row-between">
              <div style={{ fontWeight: 800, fontSize: 17 }}>
                Bạn bè ({lkFriends.length})
              </div>
              <button
                className="icon-btn"
                style={{ width: 34, height: 34 }}
                disabled={lkFriendsLoading}
                onClick={() => syncLocketAll()}
                aria-label="Đồng bộ"
              >
                <RefreshCw size={14} />
              </button>
            </div>

            <div style={{ position: 'relative' }}>
              <Search
                size={15}
                color="#8e8e9c"
                style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                className="input"
                style={{ paddingLeft: 38 }}
                placeholder="Tìm..."
                value={friendSearch}
                onChange={(e) => setFriendSearch(e.target.value)}
              />
            </div>

            <div
              className="friend-list-row"
              onClick={() => handleSelectFriendDeepHistory('all')}
            >
              <div className="row">
                <span className="avatar-circle">👥</span>
                <div style={{ fontWeight: 700, fontSize: 14 }}>Tất cả</div>
              </div>
              {selectedFriendUid === 'all' && <Check size={17} color={activeTheme.accent} />}
            </div>

            {locketSession && (
              <div
                className="friend-list-row"
                onClick={() => handleSelectFriendDeepHistory(locketSession.localId)}
              >
                <div className="row">
                  <span className="avatar-circle">
                    {lkSelf?.profilePictureUrl ? <img src={lkSelf.profilePictureUrl} alt="" /> : '👑'}
                  </span>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>Của tôi</div>
                </div>
                {selectedFriendUid === locketSession.localId && (
                  <Check size={17} color={activeTheme.accent} />
                )}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {filteredFriendsForSheet.map((f) => (
                <div
                  key={f.uid}
                  className="friend-list-row"
                  onClick={() => handleSelectFriendDeepHistory(f.uid)}
                >
                  <div className="row">
                    <span className="avatar-circle">
                      {f.profilePictureUrl ? <img src={f.profilePictureUrl} alt="" /> : '✨'}
                    </span>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>{f.displayName}</div>
                      {f.username && (
                        <div style={{ fontSize: 11.5, color: '#7e7e8c' }}>@{f.username}</div>
                      )}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 32, height: 32 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        openChatWithPeer({
                          uid: f.uid,
                          name: f.displayName,
                          avatarUrl: f.profilePictureUrl,
                        });
                      }}
                      aria-label="Nhắn tin"
                    >
                      <MessageCircle size={14} color={activeTheme.accentLight} />
                    </button>
                    {selectedFriendUid === f.uid && (
                      <Check size={17} color={activeTheme.accent} />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* BOTTOM SHEET: PROFILE & SETTINGS                             */}
      {/* ============================================================ */}
      {showProfileSheet && (
        <div className="sheet-backdrop" onClick={() => setShowProfileSheet(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />

            <div className="row-between">
              <div className="row">
                <div className="profile-ring-btn" style={{ width: 48, height: 48 }}>
                  <div className="profile-ring-inner">
                    {lkSelf?.profilePictureUrl ? (
                      <img src={lkSelf.profilePictureUrl} alt="" />
                    ) : (
                      me.avatarEmoji
                    )}
                  </div>
                </div>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 16 }}>
                    {lkSelf?.displayName || me.displayName}
                  </div>
                  <div style={{ fontSize: 12, color: '#8e8e9c', marginTop: 2 }}>
                    {lkSelf?.username ? `@${lkSelf.username}` : locketSession?.email || `@${me.username}`}
                  </div>
                </div>
              </div>
              <button className="icon-btn" style={{ width: 34, height: 34 }} onClick={() => setShowProfileSheet(false)}>
                <X size={16} />
              </button>
            </div>

            <div>
              <div className="section-label" style={{ marginBottom: 8 }}>Viền</div>
              <div className="theme-swatch-grid">
                {CAMERA_THEMES.map((t) => (
                  <button
                    key={t.id}
                    className={`theme-swatch ${themeId === t.id ? 'active' : ''}`}
                    onClick={() => setThemeId(t.id)}
                  >
                    <span className="theme-dot" style={{ background: t.ring }} />
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {widgetInfo && (
              <div className="panel" style={{ gap: 10 }}>
                <div
                  className="row-between"
                  style={{ cursor: 'pointer' }}
                  onClick={() => setShowWidgetBox((v) => !v)}
                >
                  <div className="row">
                    <Smartphone size={16} color={activeTheme.accent} />
                    <span style={{ fontWeight: 700, fontSize: 14 }}>Widget</span>
                  </div>
                  <ChevronDown size={15} color="#8e8e9c" />
                </div>

                {showWidgetBox && (
                  <>
                    <div className="row-between">
                      <span className="section-label">iOS Scriptable</span>
                      <button
                        className="btn-secondary"
                        onClick={() => copyText('scriptable', scriptableSnippet)}
                      >
                        {copiedKey === 'scriptable' ? <Check size={13} /> : <Copy size={13} />}
                        Copy
                      </button>
                    </div>
                    <div className="row-between">
                      <span className="section-label">Android KWGT</span>
                      <button
                        className="btn-secondary"
                        onClick={() => copyText('imgUrl', widgetInfo.imageUrl)}
                      >
                        {copiedKey === 'imgUrl' ? <Check size={13} /> : <Copy size={13} />}
                        Copy
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {locketSession && (
              <div className="panel" style={{ gap: 6 }}>
                <div className="row-between">
                  <div className="row">
                    <Link2 size={15} color="#4ade80" />
                    <span style={{ fontWeight: 700, fontSize: 13.5 }}>Đồng bộ Locket</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={syncToLocket}
                    onChange={(e) => setSyncToLocket(e.target.checked)}
                    style={{ accentColor: activeTheme.accent, width: 18, height: 18 }}
                  />
                </div>
              </div>
            )}

            {!installEnv.isStandalone && (
              <button
                className="install-pill-outline"
                onClick={() => {
                  setShowProfileSheet(false);
                  handleTriggerInstall();
                }}
              >
                <Smartphone size={15} color={activeTheme.accent} />
                <span>Thêm vào màn hình chính</span>
              </button>
            )}

            <button
              className="btn-secondary"
              style={{ width: '100%', color: '#ff6b6b', borderColor: 'rgba(255,77,79,0.22)' }}
              onClick={handleLogout}
            >
              <LogOut size={15} /> Đăng xuất
            </button>
          </div>
        </div>
      )}

      {renderInstallSheet()}
    </div>
  );
}
