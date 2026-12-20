import { get, api, ApiError, isNotConnected } from './apiClient.js';

/** Staff dashboard endpoints (/api/admin). Only admins and staff can call them. */
const wrap = (promise) => promise.catch((err) => {
  if (isNotConnected(err)) throw new ApiError('The admin service isn’t reachable right now. Please try again in a few minutes.', 503);
  throw err;
});
const qs = (params) => new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
const patch = (path, body) => wrap(api(path, { method: 'PATCH', body }));

export const fetchAdminOverview = () => wrap(get('/admin/overview'));
export const fetchRequests = (params) => wrap(get(`/admin/requests?${qs(params)}`));
export const updateRequestStatus = (reference, status) => patch(`/admin/requests/${encodeURIComponent(reference)}`, { status });
export const deleteRequest = (reference) => wrap(api(`/admin/requests/${encodeURIComponent(reference)}`, { method: 'DELETE' }));
export const deleteUser = (id) => wrap(api(`/admin/users/${id}`, { method: 'DELETE' }));
export const fetchAdminReviews = (status) => wrap(get(`/admin/reviews?${qs({ status })}`));
export const updateReviewStatus = (id, status) => patch(`/admin/reviews/${id}`, { status });
export const fetchUsers = (params) => wrap(get(`/admin/users?${qs(params)}`));
export const updateUserRole = (id, role) => patch(`/admin/users/${id}`, { role });
