import { get, post, api, ApiError, isNotConnected } from './apiClient.js';
import { API_BASE } from './config.js';

/** Staff mailbox endpoints (/api/admin/mail). Only admins and staff can call them. */
const NOT_AVAILABLE = 'The mail service isn’t reachable right now. Please try again in a few minutes.';
const wrap = (promise) => promise.catch((err) => {
  if (isNotConnected(err)) throw new ApiError(NOT_AVAILABLE, 503);
  throw err;
});

const qs = (params) => new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();

export const fetchFolders = () => wrap(get('/admin/mail/folders')).then((d) => d.folders);
export const fetchMessages = ({ folder, page = 1, q = '' }) => wrap(get(`/admin/mail/messages?${qs({ folder, page, q })}`));
export const fetchMessage = (folder, uid) => wrap(get(`/admin/mail/messages/${uid}?${qs({ folder })}`)).then((d) => d.message);
export const setMessageFlags = (folder, uid, flags) => wrap(post(`/admin/mail/messages/${uid}/flags?${qs({ folder })}`, flags));
export const deleteMessage = (folder, uid) => wrap(api(`/admin/mail/messages/${uid}?${qs({ folder })}`, { method: 'DELETE' }));
export const sendMail = (mail) => wrap(post('/admin/mail/send', mail));
export const attachmentUrl = (folder, uid, index) => `${API_BASE}/admin/mail/messages/${uid}/attachments/${index}?${qs({ folder })}`;
