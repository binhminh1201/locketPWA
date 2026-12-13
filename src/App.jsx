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
  if (min < 60) return `${min} phút trước`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} giờ trước`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day} ngày trước`;
  return new Date(iso).toLocaleDateString('vi-VN');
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
  const [friendSearch, setFriendSearch] = useState('');
  const [themeId, setThemeId] = useState(() => localStorage.getItem(THEME_STORAGE_KEY) || 'gold');

  const [toast, setToast] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [lastLocketError, setLastLocketError] = useState('');

  // === FEED & FRIENDS DATA ===
  const [moments, setMoments] = useState([]);
  const [lkFeed, setLkFeed] = useState(() => loadCachedFeed(loadLocketSession()?.localId));
  const [lkFeedLoading, setLkFeedLoading] = useState(false);
  const [lkSyncToken, setLkSyncToken] = useState('');
  const [lkHasMore, setLkHasMore] = useState(false);
  const [lkFriends, setLkFriends] = useState([]);
  const [lkSelf, setLkSelf] = useState(null);
  const [lkFriendsLoading, setLkFriendsLoading] = useState(false);
  const [feedSource, setFeedSource] = useState(() => (loadLocketSession() ? 'locket' : 'pwa'));
  const [selectedFriendUid, setSelectedFriendUid] = useState('all');

  // Floating Reaction Bursts: { [momentId]: [{ id, emoji, left }] }
  const [bursts, setBursts] = useState({});

  // Monthly Recap Slideshow (Locket Gold Feature!)
  const [recapOpen, setRecapOpen] = useState(false);
  const [recapIndex, setRecapIndex] = useState(0);

  // === CAMERA & GOLD CUSTOMIZER STUDIO ===
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileInputRef = useRef(null);
  const previewImgRef = useRef(null);
  const previewVideoRef = useRef(null);
  const frameBoxRef = useRef(null);
  const dragStateRef = useRef(null);

  const [facingMode, setFacingMode] = useState('user');
  const [liveZoom, setLiveZoom] = useState(1);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [cameraError, setCameraError] = useState('');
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
    startCamera(facingMode);
    return () => stopCamera();
  }, [me, view, draft, facingMode, recapOpen]);

  function stopCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }

  async function startCamera(facing) {
    stopCamera();
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Cần HTTPS để bật Camera. Bấm nút Thư viện bên trái để chọn ảnh/video.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing, width: { ideal: 1080 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch {
      setCameraError('Chưa cấp quyền camera — bấm nút Thư viện để chọn ảnh/video từ máy.');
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
    { append = false, targetUid = 'all', pages = 3, friendUidsOverride = null } = {}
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
        syncToken: append ? lkSyncToken : undefined,
        targetUid: targetUid && targetUid !== 'all' ? targetUid : undefined,
        allFriendUids: knownFriendUids,
        pages,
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
      setLkSyncToken(res.syncToken || '');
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
    const list = await loadLocketFeed(sess, { append: false, targetUid: 'all', pages: 3 });
    const discovered = [...new Set(list.map((m) => m.user).filter(Boolean))];
    await loadLocketFriends(sess, discovered);
  }

  async function handleSelectFriendDeepHistory(uid) {
    setSelectedFriendUid(uid);
    setFeedSource('locket');
    setView('feed');
    setShowFriendsSheet(false);
    if (locketSession) {
      const friendUids = lkFriends.map((f) => f.uid);
      if (uid === 'all') {
        loadLocketFeed(null, { append: false, targetUid: 'all', pages: 3, friendUidsOverride: friendUids });
      } else {
        showToast('Đang tải sâu lịch sử ảnh cũ...');
        await loadLocketFeed(null, {
          append: false,
          targetUid: uid,
          pages: 4,
          friendUidsOverride: friendUids,
        });
      }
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
      fileInputRef.current?.click();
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
    setDraft({ type: 'image', url: canvas.toDataURL('image/webp', 0.92), fromCamera: true });
    setZoom(1);
    setPanX(0);
    setPanY(0);
    setFitMode('fill');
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
        await loadLocketFeed(null, { append: false, targetUid: 'all', pages: 2 });
        setFeedSource('locket');
        setSelectedFriendUid('all');
        setView('feed');
        showToast(
          draft.type === 'video' ? 'Đã đăng Video lên Locket gốc 👑' : 'Đã gửi lên Locket gốc 👑'
        );
      } else if (pwaSaved) {
        setView('feed');
        showToast('Đã đăng lên PWA & Widget!');
      } else {
        setLastLocketError(
          'Tài khoản chưa liên kết Locket gốc (hoặc đang tắt Tự đẩy ảnh trong Cài đặt) và file vượt 9.5MB.'
        );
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

  // === LOADING / AUTH ===
  if (!authReady) {
    return (
      <div className="auth-wrap" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div className="locket-logo-box">
          <Heart size={42} fill="#141108" color="#141108" />
        </div>
        <div style={{ color: '#9898a6', fontWeight: 700 }}>Locket Gold...</div>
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
              <div className="locket-logo-box">
                <Heart size={44} fill="#141108" color="#141108" />
              </div>
              <h1 style={{ margin: '6px 0 0', fontSize: 36, fontWeight: 900, letterSpacing: '-1px' }}>
                Locket <span className="gold-text">Gold</span>
              </h1>
              <p style={{ margin: 0, color: '#9898a6', fontSize: 15, maxWidth: 290, lineHeight: 1.5 }}>
                Đăng nhập tài khoản Locket gốc — full tính năng Gold, 30+ bộ caption VIP, bộ lọc màu & lịch sử không giới hạn.
              </p>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button className="locket-btn-pill" onClick={() => setLoginScreen('locket_email')}>
                Đăng nhập bằng Locket
                <ArrowRight size={19} />
              </button>
              <button className="locket-btn-ghost" onClick={() => setLoginScreen('local')}>
                Dùng tài khoản nội bộ (không cần Locket)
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
              <h2 className="locket-step-title">Email Locket của bạn?</h2>
              <input
                className="locket-input"
                type="email"
                placeholder="Địa chỉ email"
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
                Acc dùng SĐT / Apple? Đăng nhập bằng Token
              </button>
            </div>
            <button className="locket-btn-pill" disabled={!lkEmail.trim()}>
              Tiếp tục
              <ArrowRight size={19} />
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
                <h2 className="locket-step-title">Nhập mật khẩu</h2>
                <div style={{ color: '#9898a6', fontSize: 13, marginTop: 6 }}>{lkEmail}</div>
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  className="locket-input"
                  type={showPass ? 'text' : 'password'}
                  placeholder="Mật khẩu Locket"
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
                  placeholder="LOCKET_FIREBASE_API_KEY (tùy chọn)"
                  value={lkApiKey}
                  onChange={(e) => setLkApiKey(e.target.value)}
                />
              )}
            </div>
            <button className="locket-btn-pill" disabled={authLoading || !lkPassword}>
              {authLoading ? 'Đang đăng nhập...' : 'Đăng nhập'}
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
      ? `${lkFriends.length} Bạn bè`
      : 'Locket Gold';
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

      {/* === EXACT LOCKET GOLD TOP HEADER === */}
      <header className="locket-header">
        <button
          className="profile-ring-btn"
          onClick={() => setShowProfileSheet(true)}
          title="Locket Gold & Cài đặt"
        >
          <div className="profile-ring-inner">
            {lkSelf?.profilePictureUrl ? (
              <img src={lkSelf.profilePictureUrl} alt="" />
            ) : (
              me.avatarEmoji
            )}
          </div>
          <span className="crown-mini">
            <Crown size={10} />
          </span>
        </button>

        <button
          className="friends-header-pill"
          onClick={() => setShowFriendsSheet(true)}
        >
          <Users size={16} color={activeTheme.accentLight} />
          <span>{headerFriendsLabel}</span>
          <ChevronDown size={15} color="#9898a6" />
        </button>

        <button
          className="icon-btn"
          onClick={() => setView((v) => (v === 'camera' ? 'grid' : 'camera'))}
          title={view === 'camera' ? 'Lưới lịch sử' : 'Mở Camera'}
        >
          {view === 'camera' ? <Grid3X3 size={19} /> : <Camera size={19} />}
        </button>
      </header>

      <main className="stage-wrap">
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
        {/* VIEW 1: CAMERA & GOLD STUDIO (EXACT LOCKET HOME EXPERIENCE)  */}
        {/* ============================================================ */}
        {view === 'camera' && (
          <div className="view-animate" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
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
                      <ImagePlus size={44} color={activeTheme.accent} />
                      <div style={{ color: '#c4c4d0', fontSize: 13.5, lineHeight: 1.45 }}>
                        {cameraError}
                      </div>
                      <button
                        className="btn-gold"
                        style={{ width: 'auto', padding: '11px 20px' }}
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <ImagePlus size={17} /> Chọn ảnh / video từ máy
                      </button>
                    </div>
                  ) : (
                    <>
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="squircle-media"
                        style={{
                          transform: `${facingMode === 'user' ? 'scaleX(-1) ' : ''}scale(${liveZoom})`,
                          filter: activeFilter.css,
                          transition: 'transform 0.15s ease',
                        }}
                      />
                      <button
                        className="zoom-pill"
                        onClick={() => setLiveZoom((z) => (z === 1 ? 1.5 : z === 1.5 ? 2 : 1))}
                      >
                        {liveZoom}x
                      </button>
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

                {draft && (
                  <>
                    <div
                      style={{
                        position: 'absolute',
                        top: 14,
                        left: 16,
                        padding: '5px 11px',
                        borderRadius: 999,
                        background: 'rgba(0,0,0,0.58)',
                        fontSize: 11,
                        fontWeight: 800,
                        color: activeTheme.accentLight,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        backdropFilter: 'blur(8px)',
                        zIndex: 6,
                      }}
                    >
                      <Crown size={12} />
                      {draft.type === 'video'
                        ? `Video${videoDuration > 0 ? ` · ${(trimEnd - trimStart).toFixed(1)}s` : ''}`
                        : fitMode === 'fit'
                          ? 'Khung Fit'
                          : 'Khung 1:1'}
                    </div>
                    <div className="drag-hint-pill" style={{ zIndex: 6 }}>
                      <Move size={11} style={{ verticalAlign: -1, marginRight: 4 }} />
                      Kéo để căn
                    </div>
                  </>
                )}
              </div>
            </div>

            {!draft ? (
              <>
                <div className="camera-controls">
                  <button
                    className="action-circle"
                    onClick={() => fileInputRef.current?.click()}
                    title="Chọn ảnh / video từ thư viện"
                  >
                    <ImagePlus size={24} />
                  </button>

                  <button className="shutter-btn" onClick={handleCapturePhoto} title="Chụp ảnh">
                    <div className="shutter-ring-gap">
                      <div className="shutter-inner" />
                    </div>
                  </button>

                  <button
                    className="action-circle"
                    onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))}
                    title="Đổi camera"
                  >
                    <SwitchCamera size={24} />
                  </button>
                </div>

                {/* Bottom History Pull Trigger (Exact Locket) */}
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
                      <Heart size={18} color={activeTheme.accent} />
                    )}
                    <span>Lịch sử ({activeFeedItems.length})</span>
                  </div>
                  <ChevronDown size={18} color="#9898a6" />
                </button>
              </>
            ) : (
              <>
                {/* === LOCKET GOLD+ NATIVE OVERLAY, CROP & VIDEO TRIM DECK === */}
                <div className="studio-deck">
                  <div className="mode-tabs">
                    <button
                      type="button"
                      className={`mode-tab ${studioTab === 'caption' ? 'active' : ''}`}
                      onClick={() => setStudioTab('caption')}
                    >
                      Aa Caption VIP
                    </button>
                    <button
                      type="button"
                      className={`mode-tab ${studioTab === 'frame' ? 'active' : ''}`}
                      onClick={() => setStudioTab('frame')}
                    >
                      {draft.type === 'video' ? '✂️ Cắt & Khung' : '🖼️ Căn khung & Lọc'}
                    </button>
                    <button
                      type="button"
                      className={`mode-tab ${studioTab === 'color' ? 'active' : ''}`}
                      onClick={() => {
                        setStudioTab('color');
                        setSelectedPresetKey('standard_custom_color');
                      }}
                    >
                      🌈 Phối màu
                    </button>
                  </div>

                  {studioTab === 'caption' && (
                    <>
                      <input
                        className="input"
                        placeholder="Thêm lời nhắn (hiển thị nguyên bản trên Locket)..."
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
                      {/* Video Trimmer (Only for Videos) */}
                      {draft.type === 'video' && videoDuration > 0.5 && (
                        <div className="trimmer-box">
                          <div className="row-between">
                            <span className="section-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                              <Scissors size={12} color={activeTheme.accent} />
                              Cắt đoạn video ({formatTimeSec(trimStart)} – {formatTimeSec(trimEnd)})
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
                            <div style={{ flex: 1 }}>
                              <div style={{ fontSize: 11, color: '#9898a6', marginBottom: 2 }}>
                                Bắt đầu: {formatTimeSec(trimStart)}
                              </div>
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
                                style={{ width: '100%', accentColor: activeTheme.accent }}
                              />
                            </div>
                            <div style={{ flex: 1 }}>
                              <div style={{ fontSize: 11, color: '#9898a6', marginBottom: 2 }}>
                                Kết thúc: {formatTimeSec(trimEnd)}
                              </div>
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
                                style={{ width: '100%', accentColor: activeTheme.accent }}
                              />
                            </div>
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
                              Toàn bộ ({videoDuration.toFixed(0)}s)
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
                                    Đoạn {sec}s
                                  </button>
                                )
                            )}
                          </div>
                        </div>
                      )}

                      {/* Fit / Fill 1:1 Framing Controls (Works for BOTH Image & Video!) */}
                      <div className="row-between">
                        <div className="row" style={{ gap: 6 }}>
                          <button
                            type="button"
                            className={`chip ${fitMode === 'fill' ? 'active' : ''}`}
                            onClick={() => setFitMode('fill')}
                          >
                            <Maximize2 size={13} /> Fill 1:1 (Kéo cắt)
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
                            <Minimize2 size={13} /> Fit (Giữ đủ ảnh + nền mờ)
                          </button>
                        </div>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '6px 9px' }}
                          onClick={resetFraming}
                          title="Đặt lại vị trí khung"
                        >
                          <RotateCcw size={13} />
                        </button>
                      </div>

                      <div>
                        <div className="row-between" style={{ marginBottom: 4 }}>
                          <span className="section-label">Thu phóng kích cỡ (kéo trực tiếp trên khung)</span>
                          <span style={{ fontSize: 12, color: activeTheme.accentLight, fontWeight: 800 }}>
                            {zoom.toFixed(1)}x
                          </span>
                        </div>
                        <input
                          type="range"
                          min="1"
                          max="3"
                          step="0.05"
                          value={zoom}
                          onChange={(e) => setZoom(Number(e.target.value))}
                          style={{ width: '100%', accentColor: activeTheme.accent }}
                        />
                      </div>

                      {draft.type === 'image' && (
                        <>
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
                          <label className="row" style={{ fontSize: 12.5, color: '#c4c4d0', cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={bakeOverlays}
                              onChange={(e) => setBakeOverlays(e.target.checked)}
                              style={{ accentColor: activeTheme.accent }}
                            />
                            In đè caption vào ảnh (mặc định Locket hiện pill gốc sắc nét hơn)
                          </label>
                        </>
                      )}
                    </>
                  )}

                  {studioTab === 'color' && (
                    <>
                      <input
                        className="input"
                        placeholder="Nội dung caption tùy chỉnh..."
                        value={caption}
                        onChange={(e) => setCaption(e.target.value)}
                        maxLength={120}
                      />
                      <div className="row-between">
                        <label className="row" style={{ fontSize: 12, fontWeight: 700 }}>
                          <span>Màu 1</span>
                          <input
                            type="color"
                            value={customColor1}
                            onChange={(e) => setCustomColor1(e.target.value)}
                            style={{ width: 32, height: 28, border: 'none', background: 'transparent' }}
                          />
                        </label>
                        <label className="row" style={{ fontSize: 12, fontWeight: 700 }}>
                          <span>Màu 2</span>
                          <input
                            type="color"
                            value={customColor2}
                            onChange={(e) => setCustomColor2(e.target.value)}
                            style={{ width: 32, height: 28, border: 'none', background: 'transparent' }}
                          />
                        </label>
                        <label className="row" style={{ fontSize: 12, fontWeight: 700 }}>
                          <span>Chữ</span>
                          <input
                            type="color"
                            value={customTextColor}
                            onChange={(e) => setCustomTextColor(e.target.value)}
                            style={{ width: 32, height: 28, border: 'none', background: 'transparent' }}
                          />
                        </label>
                        <input
                          className="input"
                          style={{ width: 52, textAlign: 'center', padding: '6px 4px' }}
                          value={customIcon}
                          onChange={(e) => setCustomIcon(e.target.value.slice(0, 4))}
                          placeholder="✨"
                          title="Emoji icon"
                        />
                      </div>
                      <label className="row" style={{ fontSize: 12.5, color: '#ffe066', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={isPrivatePost}
                          onChange={(e) => setIsPrivatePost(e.target.checked)}
                          style={{ accentColor: activeTheme.accent }}
                        />
                        <Lock size={13} /> Đăng riêng tư (chỉ mình tôi thấy trên Locket)
                      </label>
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
        {/* VIEW 2: EXACT LOCKET VERTICAL FEED                           */}
        {/* ============================================================ */}
        {view === 'feed' && (
          <div className="view-animate" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="row-between">
              <div className="chip-row" style={{ flex: 1 }}>
                {locketSession && (
                  <button
                    className={`chip ${feedSource === 'locket' ? 'active' : ''}`}
                    onClick={() => setFeedSource('locket')}
                  >
                    💛 Locket ({lkFeed.length})
                  </button>
                )}
                <button
                  className={`chip ${feedSource === 'pwa' ? 'active' : ''}`}
                  onClick={() => setFeedSource('pwa')}
                >
                  ☁️ Kho PWA ({moments.length})
                </button>
                {selectedFriendUid !== 'all' && (
                  <button className="chip active" onClick={() => setSelectedFriendUid('all')}>
                    {selectedFriendObj?.displayName} ✕
                  </button>
                )}
              </div>
              <button
                className="icon-btn"
                style={{ width: 36, height: 36 }}
                onClick={() => (feedSource === 'locket' ? syncLocketAll() : loadMoments())}
                title="Tải lại"
              >
                <RefreshCw size={15} />
              </button>
            </div>

            {lkFeedLoading && activeFeedItems.length === 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <div className="skeleton-card" />
                <div style={{ textAlign: 'center', color: '#9898a6', fontSize: 13, fontWeight: 700 }}>
                  Đang tải ảnh & lịch sử cũ từ Locket gốc...
                </div>
              </div>
            ) : activeFeedItems.length === 0 ? (
              <div className="panel" style={{ textAlign: 'center', padding: 28 }}>
                <div style={{ fontSize: 34, marginBottom: 8 }}>💛</div>
                <div style={{ fontWeight: 800, marginBottom: 10 }}>Chưa có khoảnh khắc nào</div>
                <button className="btn-gold" onClick={() => setView('camera')}>
                  <Camera size={17} /> Chụp hoặc tải ảnh lên
                </button>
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
                    <article key={m.id} className="moment-card">
                      <div className="squircle-outer" style={{ padding: 2.5 }}>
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

                          {/* Floating Reaction Burst */}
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

                      {/* Exact Locket Centered Author Row Below Photo */}
                      <div className="moment-author-center">
                        <span className="avatar-circle">
                          {m.authorAvatarUrl ? (
                            <img src={m.authorAvatarUrl} alt={m.authorName} />
                          ) : (
                            m.authorAvatar || '💛'
                          )}
                        </span>
                        <span style={{ fontWeight: 800, fontSize: 15 }}>{m.authorName}</span>
                        <span style={{ color: '#8e8e9c', fontSize: 13, fontWeight: 600 }}>
                          {formatRelativeTime(m.createdAt)}
                        </span>
                      </div>

                      {/* Locket Reaction + Download + Delete Pill */}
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
                          <a
                            href={vidSrc || imgSrc}
                            target="_blank"
                            rel="noreferrer"
                            className="icon-btn"
                            style={{ width: 34, height: 34 }}
                            title="Tải ảnh/video gốc"
                          >
                            <Download size={15} />
                          </a>
                          {m.isOwner && (
                            <button
                              className="icon-btn"
                              style={{ width: 34, height: 34 }}
                              onClick={() => handleDeleteMoment(m.id, isLk)}
                              title="Xóa"
                            >
                              <Trash2 size={15} color="#ff4d4f" />
                            </button>
                          )}
                        </div>
                      </div>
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
                        pages: 3,
                      })
                    }
                  >
                    {lkFeedLoading ? 'Đang tải sâu lịch sử cũ...' : 'Tải thêm ảnh cũ hơn nữa từ Locket gốc'}
                  </button>
                )}
              </div>
            )}

            {/* Floating Feed Bottom Dock (Exact Locket Feed Controls) */}
            <div className="feed-dock">
              <button
                className="icon-btn"
                onClick={() => setView('grid')}
                title="Lưới lịch sử"
              >
                <Grid3X3 size={19} />
              </button>
              <button
                className="mini-shutter"
                onClick={() => setView('camera')}
                title="Quay lại Camera"
              >
                <div className="mini-shutter-core" />
              </button>
              <button
                className="icon-btn"
                onClick={() => {
                  if (activeFeedItems.length > 0) {
                    setRecapIndex(0);
                    setRecapOpen(true);
                  } else {
                    showToast('Chưa có ảnh để phát Recap');
                  }
                }}
                title="Phát Locket Gold Recap"
              >
                <Play size={18} color={activeTheme.accentLight} />
              </button>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* VIEW 3: LOCKET GOLD UNLIMITED HISTORY GRID & RECAP           */}
        {/* ============================================================ */}
        {view === 'grid' && (
          <div className="view-animate" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="row-between">
              <div>
                <div style={{ fontWeight: 900, fontSize: 18 }}>
                  Lịch sử <span className="gold-text">Gold</span>
                </div>
                <div style={{ fontSize: 12, color: '#9898a6' }}>
                  {activeFeedItems.length} khoảnh khắc
                  {selectedFriendObj ? ` · ${selectedFriendObj.displayName}` : ''}
                </div>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <button
                  className="btn-gold"
                  style={{ width: 'auto', padding: '9px 14px', fontSize: 12.5 }}
                  onClick={() => {
                    if (activeFeedItems.length > 0) {
                      setRecapIndex(0);
                      setRecapOpen(true);
                    }
                  }}
                >
                  <Film size={15} /> Recap
                </button>
                <button
                  className="icon-btn"
                  style={{ width: 38, height: 38 }}
                  onClick={() => setView('feed')}
                  title="Xem dạng Stream"
                >
                  <Layers size={17} />
                </button>
              </div>
            </div>

            <div className="history-grid" style={{ paddingBottom: 92 }}>
              {activeFeedItems.map((m) => {
                const isLk = feedSource === 'locket' && Boolean(locketSession);
                const thumb = isLk ? m.thumbnailUrl : m.mediaUrl;
                return (
                  <div
                    key={m.id}
                    className="grid-tile"
                    onClick={() => setView('feed')}
                  >
                    <img src={thumb} alt={m.caption || 'Locket'} loading="lazy" />
                    {(m.videoUrl || m.mediaType === 'video') && (
                      <div
                        style={{
                          position: 'absolute',
                          top: 8,
                          right: 8,
                          width: 22,
                          height: 22,
                          borderRadius: 999,
                          background: 'rgba(0,0,0,0.65)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Play size={11} fill="#fff" color="#fff" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {feedSource === 'locket' && lkHasMore && (
              <button
                className="btn-secondary"
                style={{ width: '100%', marginBottom: 86 }}
                disabled={lkFeedLoading}
                onClick={() =>
                  loadLocketFeed(null, {
                    append: true,
                    targetUid: selectedFriendUid,
                    pages: 3,
                  })
                }
              >
                {lkFeedLoading ? 'Đang tải sâu lịch sử cũ...' : 'Tải thêm ảnh cũ hơn nữa'}
              </button>
            )}

            <div className="feed-dock">
              <button className="icon-btn" onClick={() => setView('feed')} title="Xem Stream">
                <Layers size={19} />
              </button>
              <button className="mini-shutter" onClick={() => setView('camera')} title="Camera">
                <div className="mini-shutter-core" />
              </button>
              <button
                className="icon-btn"
                onClick={() => syncLocketAll()}
                title="Đồng bộ mới nhất"
              >
                <RefreshCw size={18} />
              </button>
            </div>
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
      {/* BOTTOM SHEET: FRIENDS LIST FROM LOCKET GỐC                   */}
      {/* ============================================================ */}
      {showFriendsSheet && (
        <div className="sheet-backdrop" onClick={() => setShowFriendsSheet(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="row-between">
              <div style={{ fontWeight: 900, fontSize: 18 }}>
                Bạn bè Locket ({lkFriends.length})
              </div>
              <button
                className="btn-secondary"
                disabled={lkFriendsLoading}
                onClick={() => syncLocketAll()}
              >
                <RefreshCw size={14} /> Đồng bộ
              </button>
            </div>

            <div style={{ position: 'relative' }}>
              <Search
                size={16}
                color="#9898a6"
                style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                className="input"
                style={{ paddingLeft: 40 }}
                placeholder="Tìm bạn bè..."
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
                <div style={{ fontWeight: 800 }}>Tất cả bạn bè</div>
              </div>
              {selectedFriendUid === 'all' && <Check size={18} color={activeTheme.accent} />}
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
                  <div>
                    <div style={{ fontWeight: 800 }}>Ảnh của tôi</div>
                    <div style={{ fontSize: 11.5, color: '#9898a6' }}>Kéo cả lịch sử ảnh cũ trước đây</div>
                  </div>
                </div>
                {selectedFriendUid === locketSession.localId && (
                  <Check size={18} color={activeTheme.accent} />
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
                      <div style={{ fontWeight: 800, fontSize: 14 }}>{f.displayName}</div>
                      {f.username && (
                        <div style={{ fontSize: 12, color: '#9898a6' }}>@{f.username}</div>
                      )}
                    </div>
                  </div>
                  {selectedFriendUid === f.uid ? (
                    <Check size={18} color={activeTheme.accent} />
                  ) : (
                    <span style={{ fontSize: 12, color: '#9898a6', fontWeight: 700 }}>Xem ảnh</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* BOTTOM SHEET: LOCKET GOLD PROFILE, THEMES & WIDGET           */}
      {/* ============================================================ */}
      {showProfileSheet && (
        <div className="sheet-backdrop" onClick={() => setShowProfileSheet(false)}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />

            <div className="row-between">
              <div className="row">
                <div className="profile-ring-btn" style={{ width: 52, height: 52 }}>
                  <div className="profile-ring-inner">
                    {lkSelf?.profilePictureUrl ? (
                      <img src={lkSelf.profilePictureUrl} alt="" />
                    ) : (
                      me.avatarEmoji
                    )}
                  </div>
                </div>
                <div>
                  <div style={{ fontWeight: 900, fontSize: 17 }}>
                    {lkSelf?.displayName || me.displayName}
                  </div>
                  <div className="row" style={{ gap: 6, marginTop: 3 }}>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: 'var(--gold-grad)',
                        color: '#141108',
                        fontSize: 10.5,
                        fontWeight: 900,
                      }}
                    >
                      GOLD VIP
                    </span>
                    <span style={{ fontSize: 12, color: '#9898a6' }}>
                      {lkSelf?.username ? `@${lkSelf.username}` : locketSession?.email || `@${me.username}`}
                    </span>
                  </div>
                </div>
              </div>
              <button className="icon-btn" onClick={() => setShowProfileSheet(false)}>
                <X size={18} />
              </button>
            </div>

            {/* Locket Gold Camera Border Themes */}
            <div>
              <div className="section-label" style={{ marginBottom: 8 }}>
                Giao diện viền Camera (Locket Gold)
              </div>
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

            {/* Home Screen Widget Setup */}
            {widgetInfo && (
              <div className="panel" style={{ gap: 10 }}>
                <div
                  className="row-between"
                  style={{ cursor: 'pointer' }}
                  onClick={() => setShowWidgetBox((v) => !v)}
                >
                  <div className="row">
                    <Smartphone size={17} color={activeTheme.accent} />
                    <span style={{ fontWeight: 800, fontSize: 14 }}>
                      Cài Widget màn hình chính (iOS / Android)
                    </span>
                  </div>
                  <ChevronDown size={16} color="#9898a6" />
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
                        Copy JS
                      </button>
                    </div>
                    <div className="row-between">
                      <span className="section-label">Android KWGT URL</span>
                      <button
                        className="btn-secondary"
                        onClick={() => copyText('imgUrl', widgetInfo.imageUrl)}
                      >
                        {copiedKey === 'imgUrl' ? <Check size={13} /> : <Copy size={13} />}
                        Copy ảnh
                      </button>
                    </div>
                    <div className="code-box">{widgetInfo.imageUrl}</div>
                  </>
                )}
              </div>
            )}

            {/* Locket Bridge Status */}
            <div className="panel" style={{ gap: 8 }}>
              <div className="row-between">
                <div className="row">
                  <Link2 size={16} color={locketSession ? '#4ade80' : '#9898a6'} />
                  <span style={{ fontWeight: 800, fontSize: 13.5 }}>
                    {locketSession ? 'Đang đồng bộ Locket gốc' : 'Chưa liên kết Locket gốc'}
                  </span>
                </div>
                {locketSession && (
                  <label className="row" style={{ fontSize: 12, color: '#ffe066' }}>
                    <input
                      type="checkbox"
                      checked={syncToLocket}
                      onChange={(e) => setSyncToLocket(e.target.checked)}
                      style={{ accentColor: activeTheme.accent }}
                    />
                    Tự đẩy ảnh
                  </label>
                )}
              </div>
              {locketSession && (
                <div style={{ fontSize: 12, color: '#9898a6' }}>{locketSession.email}</div>
              )}
            </div>

            <button
              className="btn-secondary"
              style={{ width: '100%', color: '#ff7875', borderColor: 'rgba(255,77,79,0.3)' }}
              onClick={handleLogout}
            >
              <LogOut size={16} /> Đăng xuất
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
