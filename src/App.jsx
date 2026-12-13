import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  Check,
  ChevronLeft,
  Copy,
  Crown,
  Download,
  Eye,
  EyeOff,
  Grid3X3,
  Heart,
  ImagePlus,
  Layers,
  Link2,
  LogOut,
  RefreshCw,
  Send,
  Smartphone,
  Sparkles,
  SwitchCamera,
  Trash2,
  Unlink,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api, getToken, setToken } from './api.js';
import {
  BADGE_PRESETS,
  CAPTION_STYLES,
  FILTERS,
  renderSquareMomentBlob,
} from './utils/canvasRender.js';

const AVATAR_CHOICES = ['👑', '⚡', '🔥', '🦊', '🐱', '🌙', '🎧', '💎'];
const QUICK_REACTIONS = ['❤️', '🔥', '😂', '🥹', '✨'];
const LOCKET_BRIDGE_KEY = 'locket_bridge_session_v1';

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

function formatRelativeTime(iso) {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'vừa xong';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min} phút trước`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} giờ trước`;
  const day = Math.floor(hr / 24);
  return `${day} ngày trước`;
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
  const [authReady, setAuthReady] = useState(false);
  const [me, setMe] = useState(null);
  const [friends, setFriends] = useState([]);
  const [widgetInfo, setWidgetInfo] = useState(null);

  const [authMode, setAuthMode] = useState('login');
  const [loginScreen, setLoginScreen] = useState('welcome'); // 'welcome' | 'locket_email' | 'locket_password' | 'locket_token' | 'local'
  const [showPass, setShowPass] = useState(false);
  const [showAdvancedKey, setShowAdvancedKey] = useState(false);
  const [lkDirectToken, setLkDirectToken] = useState('');
  const [lkDirectUid, setLkDirectUid] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [avatarEmoji, setAvatarEmoji] = useState('👑');
  const [authLoading, setAuthLoading] = useState(false);

  const [tab, setTab] = useState('studio'); // 'studio' | 'feed' | 'friends'
  const [toast, setToast] = useState('');

  // Feed state
  const [moments, setMoments] = useState([]);
  const [feedAuthor, setFeedAuthor] = useState('all');
  const [feedMode, setFeedMode] = useState('stream'); // 'stream' | 'grid'
  const [loadingFeed, setLoadingFeed] = useState(false);

  // Camera & Custom Upload Studio state
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileInputRef = useRef(null);
  const previewImgRef = useRef(null);

  const [facingMode, setFacingMode] = useState('user');
  const [cameraError, setCameraError] = useState('');
  const [draft, setDraft] = useState(null); // { type: 'image'|'video', url, file?, fromCamera? }
  const [caption, setCaption] = useState('');
  const [captionStyleId, setCaptionStyleId] = useState('gold');
  const [filterId, setFilterId] = useState('none');
  const [badgeId, setBadgeId] = useState('none');
  const [badgeCustom, setBadgeCustom] = useState('');
  const [zoom, setZoom] = useState(1);
  const [bakeOverlays, setBakeOverlays] = useState(true);
  const [selectedRecipients, setSelectedRecipients] = useState(['all']);
  const [uploading, setUploading] = useState(false);

  // Friends & Widget state
  const [friendQuery, setFriendQuery] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  // Locket Original Bridge state
  const [locketSession, setLocketSession] = useState(() => loadLocketSession());
  const [syncToLocket, setSyncToLocket] = useState(true);
  const [lkEmail, setLkEmail] = useState('');
  const [lkPassword, setLkPassword] = useState('');
  const [lkApiKey, setLkApiKey] = useState(() => loadLocketSession()?.apiKey || '');
  const [lkAppCheck, setLkAppCheck] = useState(() => loadLocketSession()?.appCheckToken || '');
  const [lkAuthLoading, setLkAuthLoading] = useState(false);
  const [lkFeed, setLkFeed] = useState([]);
  const [lkFeedLoading, setLkFeedLoading] = useState(false);
  const [lkSyncToken, setLkSyncToken] = useState('');
  const [lkHasMore, setLkHasMore] = useState(false);
  const [lkFriends, setLkFriends] = useState([]);
  const [lkSelf, setLkSelf] = useState(null);
  const [lkFriendsLoading, setLkFriendsLoading] = useState(false);
  const [lkSelectedRecipients, setLkSelectedRecipients] = useState(['all']);
  const [feedSource, setFeedSource] = useState(() => (loadLocketSession() ? 'locket' : 'pwa')); // 'locket' | 'pwa'
  const [lkFeedFilter, setLkFeedFilter] = useState('all');
  const [lastLocketError, setLastLocketError] = useState('');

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

  async function loadMoments(author = feedAuthor) {
    setLoadingFeed(true);
    try {
      const data = await api.getMoments(author);
      setMoments(data.moments || []);
    } catch (err) {
      showToast(err.message);
    } finally {
      setLoadingFeed(false);
    }
  }

  useEffect(() => {
    loadSession();
  }, []);

  useEffect(() => {
    if (me) loadMoments(feedAuthor);
  }, [me, feedAuthor]);

  useEffect(() => {
    if (me && locketSession) {
      setFeedSource('locket');
      syncLocketAll(locketSession);
    }
  }, [me, locketSession?.localId]);

  // Camera lifecycle
  useEffect(() => {
    const shouldRunCamera = Boolean(me && tab === 'studio' && !draft);
    if (!shouldRunCamera) {
      stopCamera();
      return;
    }
    startCamera(facingMode);
    return () => stopCamera();
  }, [me, tab, draft, facingMode]);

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
      setCameraError('Trình duyệt cần HTTPS hoặc localhost để mở camera. Bạn vẫn có thể chọn ảnh từ thư viện.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing, width: { ideal: 1080 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraError('Chưa cấp quyền camera — bấm nút Thư viện để chọn ảnh/video tùy biến.');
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
      showToast(`Chào mừng ${res.locket.displayName}! Đã đồng bộ Locket gốc.`);
    } catch (err) {
      if (err.message.includes('LOCKET_FIREBASE_API_KEY')) {
        setShowAdvancedKey(true);
      }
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
      showToast(authMode === 'register' ? 'Đã tạo tài khoản Gold!' : 'Đăng nhập thành công!');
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
    setMe(null);
    setMoments([]);
    setDraft(null);
  }

  function handleCapturePhoto() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      fileInputRef.current?.click();
      return;
    }
    const canvas = document.createElement('canvas');
    const side = Math.min(video.videoWidth, video.videoHeight);
    canvas.width = 1080;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    const sx = (video.videoWidth - side) / 2;
    const sy = (video.videoHeight - side) / 2;
    if (facingMode === 'user') {
      ctx.translate(1080, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, sx, sy, side, side, 0, 0, 1080, 1080);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    setDraft({ type: 'image', url: dataUrl, fromCamera: true });
    setZoom(1);
  }

  function handlePickGallery(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    const url = URL.createObjectURL(file);
    setDraft({ type: isVideo ? 'video' : 'image', url, file, fromCamera: false });
    setZoom(1);
    e.target.value = '';
  }

  function clearDraft() {
    if (draft?.url?.startsWith('blob:')) URL.revokeObjectURL(draft.url);
    setDraft(null);
    setCaption('');
    setFilterId('none');
    setBadgeId('none');
    setBadgeCustom('');
    setZoom(1);
  }

  const resolvedBadgeText = useMemo(() => {
    const preset = BADGE_PRESETS.find((b) => b.id === badgeId);
    if (!preset || preset.id === 'none') return '';
    if (preset.id === 'time' && !badgeCustom.trim()) {
      const now = new Date();
      return `${preset.prefix}${now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`;
    }
    if (preset.id === 'crown' && !badgeCustom.trim()) {
      return `${preset.prefix}Locket Gold`;
    }
    return `${preset.prefix}${badgeCustom.trim() || preset.label}`;
  }, [badgeId, badgeCustom]);

  function toggleRecipient(id) {
    if (id === 'all') {
      setSelectedRecipients(['all']);
      return;
    }
    setSelectedRecipients((prev) => {
      const cleaned = prev.filter((x) => x !== 'all');
      const next = cleaned.includes(id) ? cleaned.filter((x) => x !== id) : [...cleaned, id];
      return next.length === 0 ? ['all'] : next;
    });
  }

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

  async function handleLocketLogin(e) {
    e.preventDefault();
    setLkAuthLoading(true);
    try {
      const res = await api.locketLogin({
        email: lkEmail,
        password: lkPassword,
        apiKey: lkApiKey.trim() || undefined,
      });
      const session = {
        ...res,
        apiKey: lkApiKey.trim(),
        appCheckToken: lkAppCheck.trim(),
        expiresAt: Date.now() + (res.expiresIn || 3600) * 1000,
      };
      setLocketSession(session);
      saveLocketSession(session);
      setFeedSource('locket');
      setLkPassword('');
      showToast(`Đã kết nối Locket gốc (${session.email})!`);
      syncLocketAll(session);
    } catch (err) {
      showToast(err.message);
    } finally {
      setLkAuthLoading(false);
    }
  }

  function handleLocketDisconnect() {
    setLocketSession(null);
    saveLocketSession(null);
    setLkFeed([]);
    setLkFriends([]);
    setLkSelf(null);
    setFeedSource('pwa');
    showToast('Đã ngắt kết nối Locket gốc.');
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
    } catch (err) {
      showToast(`Bạn bè Locket: ${err.message}`);
    } finally {
      setLkFriendsLoading(false);
    }
  }

  async function loadLocketFeed(explicitSession = null, { append = false } = {}) {
    const sess = explicitSession || (await ensureFreshLocketSession());
    if (!sess) return [];
    setLkFeedLoading(true);
    try {
      const res = await api.locketFeed({
        idToken: sess.idToken,
        localId: sess.localId,
        appCheckToken: sess.appCheckToken || undefined,
        syncToken: append ? lkSyncToken : undefined,
        lastFetch: append ? undefined : 1,
      });
      const incoming = res.moments || [];
      setLkFeed((prev) => {
        if (!append) return incoming;
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...incoming.filter((x) => !seen.has(x.id))];
      });
      setLkSyncToken(res.syncToken || '');
      setLkHasMore(Boolean(res.hasMore));
      return incoming;
    } catch (err) {
      showToast(`Locket gốc: ${err.message}`);
      return [];
    } finally {
      setLkFeedLoading(false);
    }
  }

  async function syncLocketAll(explicitSession = null) {
    const sess = explicitSession || (await ensureFreshLocketSession());
    if (!sess) return;
    const momentsList = await loadLocketFeed(sess, { append: false });
    const discoveredUids = [...new Set(momentsList.map((m) => m.user).filter(Boolean))];
    await loadLocketFriends(sess, discoveredUids);
  }

  async function handleLocketReact(momentUid, emoji) {
    const sess = await ensureFreshLocketSession();
    if (!sess) return;
    try {
      await api.locketReact({
        idToken: sess.idToken,
        momentUid,
        reaction: emoji,
        appCheckToken: sess.appCheckToken || undefined,
      });
      showToast(`Đã gửi ${emoji} lên Locket gốc!`);
    } catch (err) {
      showToast(err.message);
    }
  }

  async function handleLocketDelete(momentUid) {
    const sess = await ensureFreshLocketSession();
    if (!sess) return;
    try {
      await api.locketDelete({
        idToken: sess.idToken,
        momentUid,
        ownerUid: sess.localId,
        appCheckToken: sess.appCheckToken || undefined,
      });
      setLkFeed((prev) => prev.filter((m) => m.id !== momentUid));
      showToast('Đã xóa khoảnh khắc khỏi Locket gốc.');
    } catch (err) {
      showToast(err.message);
    }
  }

  function toggleLkRecipient(uid) {
    if (uid === 'all') {
      setLkSelectedRecipients(['all']);
      return;
    }
    setLkSelectedRecipients((prev) => {
      const cleaned = prev.filter((x) => x !== 'all');
      const next = cleaned.includes(uid) ? cleaned.filter((x) => x !== uid) : [...cleaned, uid];
      return next.length === 0 ? ['all'] : next;
    });
  }

  async function handlePublishMoment() {
    if (!draft) return;
    setUploading(true);
    try {
      let mediaBlob;
      let mediaName;
      if (draft.type === 'video' && draft.file) {
        mediaBlob = draft.file;
        mediaName = draft.file.name || 'moment.mp4';
      } else {
        const imgEl = previewImgRef.current;
        if (!imgEl) throw new Error('Ảnh xem trước chưa sẵn sàng.');
        mediaBlob = await renderSquareMomentBlob({
          source: imgEl,
          mirror: false,
          zoom,
          filterId,
          caption,
          captionStyleId,
          badgeText: resolvedBadgeText,
          bakeOverlays,
        });
        mediaName = mediaBlob.type === 'image/webp' ? `locket_${Date.now()}.webp` : `locket_${Date.now()}.jpg`;
      }

      const form = new FormData();
      form.append('media', mediaBlob, mediaName);
      form.append('caption', caption);
      form.append('captionStyle', captionStyleId);
      form.append('badgeType', badgeId);
      form.append('badgeText', resolvedBadgeText);
      form.append('filter', filterId);
      form.append('recipients', JSON.stringify(selectedRecipients));

      const pwaCreated = await api.uploadMoment(form);
      const fallbackMediaUrl = pwaCreated?.moment?.mediaUrl || '';

      let locketSynced = false;
      let locketErrMsg = '';
      if (locketSession && syncToLocket) {
        try {
          const fresh = await ensureFreshLocketSession();
          const lkForm = new FormData();
          lkForm.append('media', mediaBlob, mediaName);
          lkForm.append('idToken', fresh.idToken);
          lkForm.append('localId', fresh.localId);
          lkForm.append('caption', caption);
          lkForm.append('captionStyle', captionStyleId);
          lkForm.append('recipients', JSON.stringify(lkSelectedRecipients));
          if (/^https?:\/\//i.test(fallbackMediaUrl)) {
            lkForm.append('fallbackMediaUrl', fallbackMediaUrl);
          }
          if (fresh.appCheckToken) lkForm.append('appCheckToken', fresh.appCheckToken);
          await api.locketUpload(lkForm);
          locketSynced = true;
        } catch (err) {
          locketErrMsg = err.message;
        }
      }

      clearDraft();
      await loadMoments('all');
      if (locketSynced) {
        await loadLocketFeed(null, { append: false });
        setFeedSource('locket');
        setLkFeedFilter('all');
      }
      setFeedAuthor('all');
      setTab('feed');
      if (locketSynced) {
        setLastLocketError('');
        showToast('Đã đăng lên Locket gốc + cập nhật Widget!');
      } else if (locketErrMsg) {
        setLastLocketError(locketErrMsg);
        showToast(`Lỗi đẩy Locket gốc (xem chi tiết ở khung đỏ)`);
      } else {
        showToast('Đã gửi khoảnh khắc + cập nhật Widget!');
      }
    } catch (err) {
      showToast(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function handleReact(momentId, emoji) {
    try {
      const res = await api.reactMoment(momentId, emoji);
      setMoments((prev) =>
        prev.map((m) => (m.id === momentId ? { ...m, reactions: res.reactions } : m))
      );
      showToast(`Đã thả ${emoji}`);
    } catch (err) {
      showToast(err.message);
    }
  }

  async function handleDelete(momentId) {
    try {
      await api.deleteMoment(momentId);
      setMoments((prev) => prev.filter((m) => m.id !== momentId));
      showToast('Đã xóa bài.');
    } catch (err) {
      showToast(err.message);
    }
  }

  async function handleAddFriend(e) {
    e.preventDefault();
    if (!friendQuery.trim()) return;
    try {
      const res = await api.addFriend(friendQuery.trim());
      setFriendQuery('');
      await loadSession();
      showToast(`Đã kết bạn với ${res.friend.displayName}`);
    } catch (err) {
      showToast(err.message);
    }
  }

  async function copyText(key, text) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showToast('Đã copy vào clipboard!');
      setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      showToast('Không copy tự động được — hãy bôi đen copy thủ công.');
    }
  }

  if (!authReady) {
    return (
      <div className="auth-wrap" style={{ alignItems: 'center' }}>
        <Crown size={40} color="#FFB800" />
        <div style={{ color: '#9a9aa6', fontWeight: 700 }}>Đang khởi động Locket Gold...</div>
      </div>
    );
  }

  if (!me) {
    return (
      <div className="auth-wrap">
        {toast && <div className="toast">{toast}</div>}

        {/* STEP 0: LOCKET WELCOME SCREEN */}
        {loginScreen === 'welcome' && (
          <>
            <div className="locket-hero">
              <div className="locket-logo-box">
                <Heart size={42} fill="#141108" color="#141108" />
              </div>
              <h1 style={{ margin: '6px 0 0', fontSize: 34, fontWeight: 900, letterSpacing: '-0.8px' }}>
                Locket <span className="gold-text">Gold</span>
              </h1>
              <p style={{ margin: 0, color: '#9a9aa6', fontSize: 15, maxWidth: 290, lineHeight: 1.5 }}>
                Đăng nhập bằng tài khoản Locket gốc — dùng full Studio tùy biến và đồng bộ ảnh trực tiếp.
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                className="locket-btn-pill"
                onClick={() => setLoginScreen('locket_email')}
              >
                Đăng nhập bằng Locket
                <ArrowRight size={19} />
              </button>
              <button
                className="locket-btn-ghost"
                onClick={() => setLoginScreen('local')}
              >
                Dùng tài khoản nội bộ (không cần Locket)
              </button>
            </div>
          </>
        )}

        {/* STEP 1: LOCKET EMAIL */}
        {loginScreen === 'locket_email' && (
          <form
            style={{ display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-between' }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!lkEmail.trim()) return;
              setLoginScreen('locket_password');
            }}
          >
            <div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setLoginScreen('welcome')}
                title="Quay lại"
              >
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
                Acc đăng ký bằng SĐT / Apple? Đăng nhập bằng Token
              </button>
            </div>

            <button className="locket-btn-pill" disabled={!lkEmail.trim()}>
              Tiếp tục
              <ArrowRight size={19} />
            </button>
          </form>
        )}

        {/* STEP 2: LOCKET PASSWORD */}
        {loginScreen === 'locket_password' && (
          <form
            style={{ display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-between' }}
            onSubmit={handleUnifiedLocketLogin}
          >
            <div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setLoginScreen('locket_email')}
                title="Quay lại"
              >
                <ChevronLeft size={22} />
              </button>
            </div>

            <div className="locket-step-body">
              <div style={{ textAlign: 'center' }}>
                <h2 className="locket-step-title">Nhập mật khẩu</h2>
                <div style={{ color: '#9a9aa6', fontSize: 13, marginTop: 6 }}>{lkEmail}</div>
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
                    color: '#9a9aa6',
                    cursor: 'pointer',
                    padding: 6,
                  }}
                >
                  {showPass ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>

              <button
                type="button"
                className="locket-btn-ghost"
                style={{ fontSize: 12.5, padding: 4 }}
                onClick={() => setShowAdvancedKey((v) => !v)}
              >
                {showAdvancedKey ? 'Ẩn cấu hình Firebase API Key' : 'Cấu hình Firebase API Key (nếu server chưa set)'}
              </button>

              {showAdvancedKey && (
                <input
                  className="locket-input"
                  style={{ fontSize: 13, padding: '12px 14px' }}
                  placeholder="LOCKET_FIREBASE_API_KEY (AIzaSy...)"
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

        {/* STEP ALT: LOCKET DIRECT TOKEN */}
        {loginScreen === 'locket_token' && (
          <form
            style={{ display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-between' }}
            onSubmit={handleUnifiedLocketLogin}
          >
            <div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setLoginScreen('locket_email')}
                title="Quay lại"
              >
                <ChevronLeft size={22} />
              </button>
            </div>

            <div className="locket-step-body">
              <div style={{ textAlign: 'center' }}>
                <h2 className="locket-step-title">Đăng nhập bằng Token</h2>
                <div style={{ color: '#9a9aa6', fontSize: 13, marginTop: 6 }}>
                  Dành cho acc Locket dùng SĐT / Apple / Google
                </div>
              </div>
              <input
                className="locket-input"
                placeholder="Locket idToken (Bearer token)"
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

        {/* STEP LOCAL: INTERNAL ACCOUNT */}
        {loginScreen === 'local' && (
          <form
            style={{ display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-between', gap: 16 }}
            onSubmit={handleAuthSubmit}
          >
            <div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setLoginScreen('welcome')}
                title="Quay lại"
              >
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
                  style={{ flex: 1 }}
                  onClick={() => setAuthMode('login')}
                >
                  Đăng nhập
                </button>
                <button
                  type="button"
                  className={`chip ${authMode === 'register' ? 'active' : ''}`}
                  style={{ flex: 1 }}
                  onClick={() => setAuthMode('register')}
                >
                  Tạo tài khoản
                </button>
              </div>

              <input
                className="locket-input"
                placeholder="Username (vd: neon)"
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
                placeholder="Mật khẩu / PIN (tối thiểu 3 ký tự)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <button className="locket-btn-pill" disabled={authLoading}>
              <Sparkles size={18} />
              {authLoading
                ? 'Đang xử lý...'
                : authMode === 'register'
                  ? 'Tạo & Vào Locket Gold'
                  : 'Đăng nhập'}
            </button>
          </form>
        )}
      </div>
    );
  }

  const activeFilter = FILTERS.find((f) => f.id === filterId) || FILTERS[0];
  const activeCaptionStyle =
    CAPTION_STYLES.find((s) => s.id === captionStyleId) || CAPTION_STYLES[0];
  const scriptableSnippet = widgetInfo
    ? buildScriptableCode(widgetInfo.jsonUrl, widgetInfo.appUrl)
    : '';

  return (
    <div className="app-shell">
      {toast && <div className="toast">{toast}</div>}

      <header className="topbar">
        <div className="brand-pill">
          <Crown size={16} color="#FFB800" />
          <span>Locket</span>
          <span className="gold-text">GOLD</span>
        </div>
        <div className="row">
          <div className="chip" style={{ cursor: 'default' }}>
            {me.avatarEmoji} {me.displayName}
          </div>
          <button className="icon-btn" onClick={handleLogout} title="Đăng xuất">
            <LogOut size={17} />
          </button>
        </div>
      </header>

      <main className="main-content">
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
                Chi tiết lỗi Locket gốc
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
        {/* === TAB 1: CAMERA & CUSTOM UPLOAD STUDIO === */}
        {tab === 'studio' && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,video/*"
              style={{ display: 'none' }}
              onChange={handlePickGallery}
            />

            <div className="squircle-frame">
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
                    <ImagePlus size={44} color="#FFB800" />
                    <div style={{ color: '#c4c4d0', fontSize: 14, lineHeight: 1.45 }}>
                      {cameraError}
                    </div>
                    <button
                      className="btn-gold"
                      style={{ width: 'auto', padding: '11px 20px' }}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <ImagePlus size={18} /> Chọn ảnh / video từ máy
                    </button>
                  </div>
                ) : (
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="squircle-media"
                    style={{
                      transform: facingMode === 'user' ? 'scaleX(-1)' : 'none',
                      filter: activeFilter.css,
                    }}
                  />
                )
              ) : draft.type === 'video' ? (
                <video
                  src={draft.url}
                  controls
                  autoPlay
                  loop
                  playsInline
                  className="squircle-media"
                />
              ) : (
                <img
                  ref={previewImgRef}
                  src={draft.url}
                  alt="Preview"
                  className="squircle-media"
                  style={{
                    filter: activeFilter.css,
                    transform: `scale(${zoom})`,
                    transition: 'transform 0.08s linear',
                  }}
                />
              )}

              {draft && resolvedBadgeText && (
                <div className="overlay-badge">{resolvedBadgeText}</div>
              )}

              {draft && caption.trim() && (
                <div
                  className="overlay-caption"
                  style={{
                    background: activeCaptionStyle.bg,
                    color: activeCaptionStyle.fg,
                    border: `1px solid ${activeCaptionStyle.border}`,
                  }}
                >
                  {caption}
                </div>
              )}

              {draft && (
                <button
                  className="icon-btn"
                  style={{ position: 'absolute', top: 14, right: 14, background: 'rgba(0,0,0,0.65)' }}
                  onClick={clearDraft}
                  title="Hủy ảnh"
                >
                  <X size={18} />
                </button>
              )}
            </div>

            {!draft ? (
              <div className="camera-controls">
                <button
                  className="action-circle"
                  onClick={() => fileInputRef.current?.click()}
                  title="Chọn ảnh/video từ thư viện"
                >
                  <ImagePlus size={22} />
                </button>
                <button className="shutter-btn" onClick={handleCapturePhoto} title="Chụp ảnh">
                  <div className="shutter-inner" />
                </button>
                <button
                  className="action-circle"
                  onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))}
                  title="Đổi camera"
                >
                  <SwitchCamera size={22} />
                </button>
              </div>
            ) : (
              <div className="panel">
                <input
                  className="input"
                  placeholder="Viết caption Locket Gold..."
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  maxLength={120}
                />

                <div>
                  <div className="section-label" style={{ marginBottom: 6 }}>
                    Style Caption Gold
                  </div>
                  <div className="chip-row">
                    {CAPTION_STYLES.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        className={`chip ${captionStyleId === s.id ? 'active' : ''}`}
                        onClick={() => setCaptionStyleId(s.id)}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                {draft.type === 'image' && (
                  <>
                    <div>
                      <div className="section-label" style={{ marginBottom: 6 }}>
                        Bộ lọc màu
                      </div>
                      <div className="chip-row">
                        {FILTERS.map((f) => (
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
                    </div>

                    <div>
                      <div className="row-between" style={{ marginBottom: 4 }}>
                        <span className="section-label">Zoom crop 1:1</span>
                        <span style={{ fontSize: 12, color: '#ffe066', fontWeight: 700 }}>
                          {zoom.toFixed(1)}x
                        </span>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max="2.5"
                        step="0.1"
                        value={zoom}
                        onChange={(e) => setZoom(Number(e.target.value))}
                        style={{ width: '100%', accentColor: '#FFB800' }}
                      />
                    </div>
                  </>
                )}

                <div>
                  <div className="section-label" style={{ marginBottom: 6 }}>
                    Smart Badge (Giờ / Nhạc / Vị trí / Gold)
                  </div>
                  <div className="chip-row">
                    {BADGE_PRESETS.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        className={`chip ${badgeId === b.id ? 'active' : ''}`}
                        onClick={() => setBadgeId(b.id)}
                      >
                        {b.prefix}
                        {b.label}
                      </button>
                    ))}
                  </div>
                  {badgeId !== 'none' && (
                    <input
                      className="input"
                      style={{ marginTop: 8 }}
                      placeholder="Nội dung badge tùy chỉnh (để trống dùng mặc định)"
                      value={badgeCustom}
                      onChange={(e) => setBadgeCustom(e.target.value)}
                      maxLength={40}
                    />
                  )}
                </div>

                {draft.type === 'image' && (
                  <label className="row" style={{ fontSize: 13, color: '#c4c4d0', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={bakeOverlays}
                      onChange={(e) => setBakeOverlays(e.target.checked)}
                      style={{ accentColor: '#FFB800' }}
                    />
                    Ghi trực tiếp caption & badge vào ảnh (hiển thị đẹp trên Widget)
                  </label>
                )}

                <div>
                  <div className="section-label" style={{ marginBottom: 6 }}>
                    {locketSession && syncToLocket
                      ? `Gửi tới bạn bè Locket gốc (${lkFriends.length})`
                      : `Gửi tới (${friends.length})`}
                  </div>
                  {locketSession && syncToLocket ? (
                    <div className="chip-row">
                      <button
                        type="button"
                        className={`chip ${lkSelectedRecipients.includes('all') ? 'active' : ''}`}
                        onClick={() => toggleLkRecipient('all')}
                      >
                        Tất cả ({lkFriends.length})
                      </button>
                      {lkFriends.map((f) => (
                        <button
                          key={f.uid}
                          type="button"
                          className={`chip ${lkSelectedRecipients.includes(f.uid) ? 'active' : ''}`}
                          onClick={() => toggleLkRecipient(f.uid)}
                        >
                          {f.profilePictureUrl && (
                            <img src={f.profilePictureUrl} alt="" className="chip-avatar" />
                          )}
                          {f.displayName}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="chip-row">
                      <button
                        type="button"
                        className={`chip ${selectedRecipients.includes('all') ? 'active' : ''}`}
                        onClick={() => toggleRecipient('all')}
                      >
                        Tất cả ({friends.length})
                      </button>
                      {friends.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          className={`chip ${selectedRecipients.includes(f.id) ? 'active' : ''}`}
                          onClick={() => toggleRecipient(f.id)}
                        >
                          {f.avatarEmoji} {f.displayName}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {locketSession ? (
                  <label
                    className="row"
                    style={{
                      fontSize: 13,
                      color: '#ffe066',
                      fontWeight: 700,
                      cursor: 'pointer',
                      padding: '8px 10px',
                      borderRadius: 12,
                      background: 'rgba(255, 184, 0, 0.12)',
                      border: '1px solid rgba(255, 184, 0, 0.35)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={syncToLocket}
                      onChange={(e) => setSyncToLocket(e.target.checked)}
                      style={{ accentColor: '#FFB800' }}
                    />
                    Đồng bộ đăng thẳng lên Locket gốc ({locketSession.email})
                  </label>
                ) : (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setTab('locket')}
                  >
                    <Link2 size={15} /> Liên kết tài khoản Locket gốc để đăng đồng bộ
                  </button>
                )}

                <button className="btn-gold" disabled={uploading} onClick={handlePublishMoment}>
                  <Send size={18} />
                  {uploading
                    ? 'Đang đăng...'
                    : locketSession && syncToLocket
                      ? 'Gửi lên PWA + Locket gốc'
                      : 'Gửi khoảnh khắc'}
                </button>
              </div>
            )}
          </>
        )}

        {/* === TAB 2: FEED & UNLIMITED HISTORY GRID === */}
        {tab === 'feed' && (
          <>
            {locketSession && (
              <div className="row" style={{ gap: 8 }}>
                <button
                  className={`chip ${feedSource === 'locket' ? 'active' : ''}`}
                  style={{ flex: 1 }}
                  onClick={() => setFeedSource('locket')}
                >
                  Locket gốc ({lkFeed.length})
                </button>
                <button
                  className={`chip ${feedSource === 'pwa' ? 'active' : ''}`}
                  style={{ flex: 1 }}
                  onClick={() => setFeedSource('pwa')}
                >
                  Kho PWA ({moments.length})
                </button>
              </div>
            )}

            {feedSource === 'locket' && locketSession ? (
              <>
                <div className="row-between">
                  <div className="chip-row" style={{ flex: 1 }}>
                    <button
                      className={`chip ${lkFeedFilter === 'all' ? 'active' : ''}`}
                      onClick={() => setLkFeedFilter('all')}
                    >
                      Tất cả
                    </button>
                    <button
                      className={`chip ${lkFeedFilter === locketSession.localId ? 'active' : ''}`}
                      onClick={() => setLkFeedFilter(locketSession.localId)}
                    >
                      Của tôi
                    </button>
                    {lkFriends.map((f) => (
                      <button
                        key={f.uid}
                        className={`chip ${lkFeedFilter === f.uid ? 'active' : ''}`}
                        onClick={() => setLkFeedFilter(f.uid)}
                      >
                        {f.profilePictureUrl && (
                          <img src={f.profilePictureUrl} alt="" className="chip-avatar" />
                        )}
                        {f.displayName}
                      </button>
                    ))}
                  </div>
                  <button
                    className="icon-btn"
                    onClick={() => setFeedMode((m) => (m === 'stream' ? 'grid' : 'stream'))}
                    title="Đổi chế độ xem Lưới / Stream"
                  >
                    {feedMode === 'stream' ? <Grid3X3 size={18} /> : <Layers size={18} />}
                  </button>
                  <button
                    className="icon-btn"
                    onClick={() => syncLocketAll()}
                    title="Tải lại Locket gốc"
                  >
                    <RefreshCw size={17} />
                  </button>
                </div>

                {(() => {
                  const filteredLk =
                    lkFeedFilter === 'all'
                      ? lkFeed
                      : lkFeed.filter((m) => m.user === lkFeedFilter);

                  if (lkFeedLoading && filteredLk.length === 0) {
                    return (
                      <div className="panel" style={{ textAlign: 'center', color: '#9a9aa6' }}>
                        Đang tải ảnh & lịch sử từ Locket gốc...
                      </div>
                    );
                  }
                  if (filteredLk.length === 0) {
                    return (
                      <div className="panel" style={{ textAlign: 'center', padding: 26 }}>
                        <div style={{ fontSize: 30, marginBottom: 8 }}>💛</div>
                        <div style={{ fontWeight: 700, marginBottom: 6 }}>
                          Chưa có ảnh nào trong bộ lọc này
                        </div>
                        <button className="btn-gold" onClick={() => syncLocketAll()}>
                          <RefreshCw size={16} /> Đồng bộ lại Locket gốc
                        </button>
                      </div>
                    );
                  }
                  if (feedMode === 'grid') {
                    return (
                      <>
                        <div className="history-grid">
                          {filteredLk.map((m) => (
                            <div
                              key={m.id}
                              className="grid-tile"
                              onClick={() => setFeedMode('stream')}
                              title={m.caption || m.authorName}
                            >
                              {m.videoUrl ? (
                                <video src={m.videoUrl} poster={m.thumbnailUrl} muted playsInline />
                              ) : (
                                <img src={m.thumbnailUrl} alt={m.caption || 'Locket'} loading="lazy" />
                              )}
                            </div>
                          ))}
                        </div>
                        {lkHasMore && (
                          <button
                            className="btn-secondary"
                            disabled={lkFeedLoading}
                            onClick={() => loadLocketFeed(null, { append: true })}
                          >
                            {lkFeedLoading ? 'Đang tải thêm...' : 'Tải thêm ảnh cũ từ Locket gốc'}
                          </button>
                        )}
                      </>
                    );
                  }
                  return (
                    <div>
                      {filteredLk.map((m) => (
                        <article key={m.id} className="moment-card">
                          <div className="moment-meta">
                            <div className="author-pill">
                              <span className="avatar-circle">
                                {m.authorAvatarUrl ? (
                                  <img src={m.authorAvatarUrl} alt={m.authorName} />
                                ) : (
                                  '💛'
                                )}
                              </span>
                              <div>
                                <div>{m.authorName}</div>
                                <div style={{ fontSize: 11, color: '#9a9aa6', fontWeight: 500 }}>
                                  {formatRelativeTime(m.createdAt)}
                                </div>
                              </div>
                            </div>
                            <div className="row">
                              {(m.videoUrl || m.thumbnailUrl) && (
                                <a
                                  href={m.videoUrl || m.thumbnailUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="icon-btn"
                                  title="Tải ảnh/video gốc"
                                >
                                  <Download size={16} />
                                </a>
                              )}
                              {m.isOwner && (
                                <button
                                  className="icon-btn"
                                  onClick={() => handleLocketDelete(m.id)}
                                  title="Xóa khỏi Locket gốc"
                                >
                                  <Trash2 size={16} color="#ff4d4f" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="squircle-frame">
                            {m.videoUrl ? (
                              <video
                                src={m.videoUrl}
                                poster={m.thumbnailUrl}
                                controls
                                playsInline
                                className="squircle-media"
                              />
                            ) : (
                              <img
                                src={m.thumbnailUrl}
                                alt={m.caption || 'Locket'}
                                className="squircle-media"
                                loading="lazy"
                              />
                            )}
                            {m.caption && (
                              <div
                                className="overlay-caption"
                                style={{
                                  background: 'rgba(18, 18, 22, 0.78)',
                                  color: '#FFFFFF',
                                  border: '1px solid rgba(255,255,255,0.2)',
                                }}
                              >
                                {m.caption}
                              </div>
                            )}
                          </div>

                          <div className="react-bar">
                            <div className="row" style={{ gap: 2 }}>
                              {QUICK_REACTIONS.map((em) => (
                                <button
                                  key={em}
                                  className="react-btn"
                                  onClick={() => handleLocketReact(m.id, em)}
                                >
                                  {em}
                                </button>
                              ))}
                            </div>
                            <div style={{ fontSize: 11, color: '#9a9aa6', paddingRight: 10 }}>
                              Gửi reaction tới Locket gốc
                            </div>
                          </div>
                        </article>
                      ))}

                      {lkHasMore && (
                        <button
                          className="btn-secondary"
                          style={{ width: '100%' }}
                          disabled={lkFeedLoading}
                          onClick={() => loadLocketFeed(null, { append: true })}
                        >
                          {lkFeedLoading ? 'Đang tải thêm...' : 'Tải thêm ảnh cũ từ Locket gốc'}
                        </button>
                      )}
                    </div>
                  );
                })()}
              </>
            ) : (
              <>
                <div className="row-between">
                  <div className="chip-row" style={{ flex: 1 }}>
                    <button
                      className={`chip ${feedAuthor === 'all' ? 'active' : ''}`}
                      onClick={() => setFeedAuthor('all')}
                    >
                      Tất cả
                    </button>
                    <button
                      className={`chip ${feedAuthor === me.id ? 'active' : ''}`}
                      onClick={() => setFeedAuthor(me.id)}
                    >
                      Của tôi
                    </button>
                    {friends.map((f) => (
                      <button
                        key={f.id}
                        className={`chip ${feedAuthor === f.id ? 'active' : ''}`}
                        onClick={() => setFeedAuthor(f.id)}
                      >
                        {f.avatarEmoji} {f.displayName}
                      </button>
                    ))}
                  </div>
                  <button
                    className="icon-btn"
                    onClick={() => setFeedMode((m) => (m === 'stream' ? 'grid' : 'stream'))}
                    title="Đổi chế độ xem Lưới / Stream"
                  >
                    {feedMode === 'stream' ? <Grid3X3 size={18} /> : <Layers size={18} />}
                  </button>
                  <button className="icon-btn" onClick={() => loadMoments(feedAuthor)} title="Tải lại">
                    <RefreshCw size={17} />
                  </button>
                </div>

                {loadingFeed && moments.length === 0 ? (
                  <div className="panel" style={{ textAlign: 'center', color: '#9a9aa6' }}>
                    Đang tải khoảnh khắc...
                  </div>
                ) : moments.length === 0 ? (
                  <div className="panel" style={{ textAlign: 'center', padding: 28 }}>
                    <div style={{ fontSize: 32, marginBottom: 8 }}>📸</div>
                    <div style={{ fontWeight: 700, marginBottom: 6 }}>Chưa có khoảnh khắc nào</div>
                    <div style={{ color: '#9a9aa6', fontSize: 13, marginBottom: 14 }}>
                      Chụp hoặc chọn ảnh tùy biến từ thư viện để đăng bài đầu tiên.
                    </div>
                    <button className="btn-gold" onClick={() => setTab('studio')}>
                      <Camera size={18} /> Mở Studio
                    </button>
                  </div>
                ) : feedMode === 'grid' ? (
                  <div className="history-grid">
                    {moments.map((m) => (
                      <div
                        key={m.id}
                        className="grid-tile"
                        onClick={() => setFeedMode('stream')}
                        title={m.caption || m.authorName}
                      >
                        {m.mediaType === 'video' ? (
                          <video src={m.mediaUrl} muted playsInline />
                        ) : (
                          <img src={m.mediaUrl} alt={m.caption || 'moment'} loading="lazy" />
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div>
                    {moments.map((m) => {
                      const styleObj =
                        CAPTION_STYLES.find((s) => s.id === m.captionStyle) || CAPTION_STYLES[0];
                      return (
                        <article key={m.id} className="moment-card">
                          <div className="moment-meta">
                            <div className="author-pill">
                              <span className="avatar-circle">{m.authorAvatar}</span>
                              <div>
                                <div>{m.authorName}</div>
                                <div style={{ fontSize: 11, color: '#9a9aa6', fontWeight: 500 }}>
                                  {formatRelativeTime(m.createdAt)}
                                </div>
                              </div>
                            </div>
                            <div className="row">
                              <a
                                href={m.mediaUrl}
                                download
                                className="icon-btn"
                                title="Tải ảnh gốc"
                                style={{ textDecoration: 'none' }}
                              >
                                <Download size={16} />
                              </a>
                              {m.isOwner && (
                                <button
                                  className="icon-btn"
                                  onClick={() => handleDelete(m.id)}
                                  title="Xóa"
                                >
                                  <Trash2 size={16} color="#ff4d4f" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="squircle-frame">
                            {m.mediaType === 'video' ? (
                              <video
                                src={m.mediaUrl}
                                controls
                                playsInline
                                className="squircle-media"
                              />
                            ) : (
                              <img
                                src={m.mediaUrl}
                                alt={m.caption || 'Locket'}
                                className="squircle-media"
                                loading="lazy"
                              />
                            )}
                            {m.mediaType === 'video' && m.caption && (
                              <div
                                className="overlay-caption"
                                style={{
                                  background: styleObj.bg,
                                  color: styleObj.fg,
                                  border: `1px solid ${styleObj.border}`,
                                }}
                              >
                                {m.caption}
                              </div>
                            )}
                          </div>

                          <div className="react-bar">
                            <div className="row" style={{ gap: 2 }}>
                              {QUICK_REACTIONS.map((em) => (
                                <button
                                  key={em}
                                  className="react-btn"
                                  onClick={() => handleReact(m.id, em)}
                                >
                                  {em}
                                </button>
                              ))}
                            </div>
                            {m.reactions?.length > 0 && (
                              <div style={{ fontSize: 12, color: '#ffe066', fontWeight: 700, paddingRight: 8 }}>
                                {m.reactions.slice(-3).map((r) => r.emoji).join(' ')} {m.reactions.length}
                              </div>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* === TAB 3: LOCKET ORIGINAL BRIDGE === */}
        {tab === 'locket' && (
          <>
            {!locketSession ? (
              <form className="panel" onSubmit={handleLocketLogin}>
                <div className="row">
                  <Link2 size={18} color="#FFB800" />
                  <div style={{ fontWeight: 800, fontSize: 15 }}>
                    Đăng nhập tài khoản Locket gốc
                  </div>
                </div>
                <div style={{ fontSize: 13, color: '#9a9aa6', lineHeight: 1.45 }}>
                  Kết nối để ảnh chỉnh sửa từ Studio (chọn thư viện, filter, badge, caption) tự động đăng thẳng lên app Locket gốc và xem feed Locket ngay tại đây.
                </div>

                <input
                  className="input"
                  type="email"
                  placeholder="Email tài khoản Locket gốc"
                  value={lkEmail}
                  onChange={(e) => setLkEmail(e.target.value)}
                  required
                />
                <input
                  className="input"
                  type="password"
                  placeholder="Mật khẩu Locket gốc"
                  value={lkPassword}
                  onChange={(e) => setLkPassword(e.target.value)}
                  required
                />
                <input
                  className="input"
                  placeholder="Firebase API Key của Locket (để trống nếu đã set env trên Render)"
                  value={lkApiKey}
                  onChange={(e) => setLkApiKey(e.target.value)}
                />
                <input
                  className="input"
                  placeholder="X-Firebase-AppCheck (tùy chọn, để trống nếu không bị 403)"
                  value={lkAppCheck}
                  onChange={(e) => setLkAppCheck(e.target.value)}
                />

                <button className="btn-gold" disabled={lkAuthLoading}>
                  <Link2 size={17} />
                  {lkAuthLoading ? 'Đang kết nối...' : 'Kết nối Locket gốc'}
                </button>
              </form>
            ) : (
              <>
                <div className="panel">
                  <div className="row-between">
                    <div className="author-pill">
                      <span className="avatar-circle">
                        {lkSelf?.profilePictureUrl ? (
                          <img src={lkSelf.profilePictureUrl} alt="" />
                        ) : (
                          '💛'
                        )}
                      </span>
                      <div>
                        <div className="section-label">Đã liên kết Locket gốc</div>
                        <div style={{ fontWeight: 800, marginTop: 2 }} className="gold-text">
                          {lkSelf?.displayName || locketSession.email}
                        </div>
                        <div style={{ fontSize: 11, color: '#9a9aa6' }}>
                          {lkSelf?.username ? `@${lkSelf.username} · ` : ''}
                          {locketSession.email}
                        </div>
                      </div>
                    </div>
                    <div className="row">
                      <button
                        className="icon-btn"
                        onClick={() => syncLocketAll()}
                        title="Đồng bộ bạn bè & feed Locket gốc"
                      >
                        <RefreshCw size={16} />
                      </button>
                      <button
                        className="icon-btn"
                        onClick={handleLocketDisconnect}
                        title="Ngắt kết nối"
                      >
                        <Unlink size={16} color="#ff4d4f" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="panel">
                  <div className="row-between">
                    <div className="section-label">
                      Danh sách bạn bè Locket gốc ({lkFriends.length})
                    </div>
                    <button
                      className="btn-secondary"
                      style={{ padding: '6px 10px', fontSize: 12 }}
                      disabled={lkFriendsLoading}
                      onClick={() => syncLocketAll()}
                    >
                      <RefreshCw size={13} />
                      {lkFriendsLoading ? 'Đang tải...' : 'Đồng bộ'}
                    </button>
                  </div>

                  {lkFriends.length === 0 ? (
                    <div style={{ fontSize: 13, color: '#9a9aa6' }}>
                      {lkFriendsLoading
                        ? 'Đang lấy danh sách bạn bè từ Locket gốc...'
                        : 'Chưa thấy bạn bè nào — bấm Đồng bộ để tải từ Locket gốc.'}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {lkFriends.map((f) => (
                        <div key={f.uid} className="friend-list-row">
                          <div className="author-pill">
                            <span className="avatar-circle">
                              {f.profilePictureUrl ? (
                                <img src={f.profilePictureUrl} alt={f.displayName} />
                              ) : (
                                '✨'
                              )}
                            </span>
                            <div>
                              <div style={{ fontSize: 14, fontWeight: 700 }}>{f.displayName}</div>
                              {f.username && (
                                <div style={{ fontSize: 11.5, color: '#9a9aa6' }}>@{f.username}</div>
                              )}
                            </div>
                          </div>
                          <button
                            className="btn-secondary"
                            style={{ padding: '6px 10px', fontSize: 12 }}
                            onClick={() => {
                              setFeedSource('locket');
                              setLkFeedFilter(f.uid);
                              setTab('feed');
                            }}
                          >
                            Xem ảnh
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  className="btn-gold"
                  onClick={() => {
                    setFeedSource('locket');
                    setLkFeedFilter('all');
                    setTab('feed');
                  }}
                >
                  <Heart size={17} /> Xem toàn bộ Feed & Ảnh cũ ({lkFeed.length})
                </button>
              </>
            )}
          </>
        )}

        {/* === TAB 4: FRIENDS & WIDGET SETUP === */}
        {tab === 'friends' && (
          <>
            <div className="panel">
              <div className="row-between">
                <div>
                  <div className="section-label">Mã mời của bạn</div>
                  <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }} className="gold-text">
                    {me.inviteCode}
                  </div>
                  <div style={{ fontSize: 12, color: '#9a9aa6' }}>username: @{me.username}</div>
                </div>
                <button
                  className="btn-secondary"
                  onClick={() => copyText('invite', me.inviteCode)}
                >
                  {copiedKey === 'invite' ? <Check size={15} /> : <Copy size={15} />}
                  Copy mã
                </button>
              </div>

              <form className="row" onSubmit={handleAddFriend}>
                <input
                  className="input"
                  placeholder="Nhập username hoặc mã mời bạn bè..."
                  value={friendQuery}
                  onChange={(e) => setFriendQuery(e.target.value)}
                />
                <button className="btn-gold" style={{ width: 'auto', padding: '12px 16px' }}>
                  <UserPlus size={18} />
                </button>
              </form>

              <div>
                <div className="section-label" style={{ marginBottom: 8 }}>
                  Bạn bè ({friends.length})
                </div>
                {friends.length === 0 ? (
                  <div style={{ fontSize: 13, color: '#9a9aa6' }}>
                    Chưa có bạn bè. Gửi mã mời cho bạn bè cùng đăng ký để ảnh tự hiện lên Widget của nhau.
                  </div>
                ) : (
                  <div className="chip-row">
                    {friends.map((f) => (
                      <div key={f.id} className="chip">
                        {f.avatarEmoji} {f.displayName} (@{f.username})
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {widgetInfo && (
              <div className="panel">
                <div className="row">
                  <Smartphone size={18} color="#FFB800" />
                  <div style={{ fontWeight: 800, fontSize: 15 }}>
                    Cài Home Screen Widget (iOS & Android)
                  </div>
                </div>

                <div>
                  <div className="row-between" style={{ marginBottom: 6 }}>
                    <span className="section-label">1. iOS — Scriptable (Free trên App Store)</span>
                    <button
                      className="btn-secondary"
                      onClick={() => copyText('scriptable', scriptableSnippet)}
                    >
                      {copiedKey === 'scriptable' ? <Check size={14} /> : <Copy size={14} />}
                      Copy JS
                    </button>
                  </div>
                  <div className="code-box" style={{ maxHeight: 140 }}>
                    {scriptableSnippet}
                  </div>
                </div>

                <div>
                  <div className="row-between" style={{ marginBottom: 6 }}>
                    <span className="section-label">2. Android — KWGT Direct Image URL</span>
                    <button
                      className="btn-secondary"
                      onClick={() => copyText('imgUrl', widgetInfo.imageUrl)}
                    >
                      {copiedKey === 'imgUrl' ? <Check size={14} /> : <Copy size={14} />}
                      Copy URL
                    </button>
                  </div>
                  <div className="code-box">{widgetInfo.imageUrl}</div>
                </div>

                <div>
                  <div className="row-between" style={{ marginBottom: 6 }}>
                    <span className="section-label">Widget JSON Endpoint</span>
                    <button
                      className="btn-secondary"
                      onClick={() => copyText('jsonUrl', widgetInfo.jsonUrl)}
                    >
                      {copiedKey === 'jsonUrl' ? <Check size={14} /> : <Copy size={14} />}
                      Copy JSON
                    </button>
                  </div>
                  <div className="code-box">{widgetInfo.jsonUrl}</div>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      <nav className="bottom-nav">
        <button
          className={`nav-item ${tab === 'studio' ? 'active' : ''}`}
          onClick={() => setTab('studio')}
        >
          <Camera size={21} />
          <span>Studio</span>
        </button>
        <button
          className={`nav-item ${tab === 'feed' ? 'active' : ''}`}
          onClick={() => setTab('feed')}
        >
          <Heart size={21} />
          <span>Feed</span>
        </button>
        <button
          className={`nav-item ${tab === 'locket' ? 'active' : ''}`}
          onClick={() => setTab('locket')}
        >
          <Link2 size={21} />
          <span>Locket</span>
        </button>
        <button
          className={`nav-item ${tab === 'friends' ? 'active' : ''}`}
          onClick={() => setTab('friends')}
        >
          <Users size={21} />
          <span>Widget</span>
        </button>
      </nav>
    </div>
  );
}
