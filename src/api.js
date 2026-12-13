const TOKEN_KEY = 'locket_gold_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request(path, options = {}) {
  const token = getToken();
  const headers = { ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!(options.body instanceof FormData) && options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new Error(
        `Server Render vừa quá tải hoặc đang khởi động lại (${res.status}) — chờ 10 giây rồi thử lại (với video dài nên cắt đoạn <= 15s).`
      );
    }
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  register: (payload) =>
    request('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) =>
    request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  me: () => request('/api/me'),
  updateProfile: (payload) =>
    request('/api/me/profile', { method: 'POST', body: JSON.stringify(payload) }),
  addFriend: (query) =>
    request('/api/friends/add', { method: 'POST', body: JSON.stringify({ query }) }),
  getMoments: (authorId = 'all') =>
    request(`/api/moments?authorId=${encodeURIComponent(authorId)}`),
  uploadMoment: (formData) =>
    request('/api/moments', { method: 'POST', body: formData }),
  reactMoment: (id, emoji) =>
    request(`/api/moments/${id}/react`, { method: 'POST', body: JSON.stringify({ emoji }) }),
  deleteMoment: (id) => request(`/api/moments/${id}`, { method: 'DELETE' }),

  // Locket Original Bridge
  locketSignInUnified: (payload) =>
    request('/api/auth/locket-signin', { method: 'POST', body: JSON.stringify(payload) }),
  locketLogin: (payload) =>
    request('/api/locket/login', { method: 'POST', body: JSON.stringify(payload) }),
  locketRefresh: (payload) =>
    request('/api/locket/refresh', { method: 'POST', body: JSON.stringify(payload) }),
  locketFriends: (payload) =>
    request('/api/locket/friends', { method: 'POST', body: JSON.stringify(payload) }),
  locketFeed: (payload) =>
    request('/api/locket/feed', { method: 'POST', body: JSON.stringify(payload) }),
  locketViews: (payload) =>
    request('/api/locket/views', { method: 'POST', body: JSON.stringify(payload) }),
  locketConversations: (payload) =>
    request('/api/locket/conversations', { method: 'POST', body: JSON.stringify(payload) }),
  locketMessages: (payload) =>
    request('/api/locket/messages', { method: 'POST', body: JSON.stringify(payload) }),
  locketChatSend: (payload) =>
    request('/api/locket/chat/send', { method: 'POST', body: JSON.stringify(payload) }),
  locketChatRead: (payload) =>
    request('/api/locket/chat/read', { method: 'POST', body: JSON.stringify(payload) }),
  locketReact: (payload) =>
    request('/api/locket/react', { method: 'POST', body: JSON.stringify(payload) }),
  locketDelete: (payload) =>
    request('/api/locket/delete', { method: 'POST', body: JSON.stringify(payload) }),
  locketUpload: (formData) =>
    request('/api/locket/upload', { method: 'POST', body: formData }),
};
