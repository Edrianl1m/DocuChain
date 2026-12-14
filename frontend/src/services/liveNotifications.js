// Live notifications: one Server-Sent Events connection per open tab.
// The server pushes each new notification and the unread count the moment it
// happens, so nothing needs a page refresh. Pages listen with onLive(...).
//   'docuchain:notification'  detail = the new notification
//   'docuchain:unread'        detail = { unread }
import { getNotificationStreamTicket, getUnreadCount } from './api'

let source = null
let retryTimer = null
let pollTimer = null
let users = 0
let failures = 0

const emit = (name, detail) => window.dispatchEvent(new CustomEvent(name, { detail }))

async function connect() {
  clearTimeout(retryTimer)
  if (!localStorage.getItem('token') || users === 0) return
  try {
    const res = await getNotificationStreamTicket()
    if (users === 0) return
    source = new EventSource(`/api/notifications/stream?ticket=${encodeURIComponent(res.data.ticket)}`)
    source.addEventListener('open', () => { failures = 0; stopPolling() })
    source.addEventListener('notification', e => emit('docuchain:notification', JSON.parse(e.data)))
    source.addEventListener('unread', e => emit('docuchain:unread', JSON.parse(e.data)))
    source.addEventListener('error', () => {
      // The ticket is single-use: get a new one and reconnect
      source?.close()
      source = null
      failures += 1
      if (failures >= 3) startPolling()
      retryTimer = setTimeout(connect, Math.min(30000, 3000 * failures))
    })
  } catch {
    failures += 1
    if (failures >= 3) startPolling()
    retryTimer = setTimeout(connect, Math.min(30000, 3000 * failures))
  }
}

// Fallback when a network blocks the live connection: ask every 20 seconds
function startPolling() {
  if (pollTimer) return
  const check = () => getUnreadCount().then(r => emit('docuchain:unread', r.data)).catch(() => {})
  check()
  pollTimer = setInterval(check, 20000)
}
function stopPolling() {
  clearInterval(pollTimer)
  pollTimer = null
}

/** Start the live connection (shared by every component that uses it). Returns stop(). */
export function startLive() {
  users += 1
  if (users === 1) connect()
  return () => {
    users -= 1
    if (users === 0) {
      clearTimeout(retryTimer)
      stopPolling()
      source?.close()
      source = null
    }
  }
}

/** Listen to a live event; returns the function that stops listening. */
export function onLive(name, handler) {
  const fn = e => handler(e.detail)
  window.addEventListener(`docuchain:${name}`, fn)
  return () => window.removeEventListener(`docuchain:${name}`, fn)
}

/** Tell listeners the unread count changed (after marking read here). */
export function refreshUnread() {
  getUnreadCount().then(r => emit('docuchain:unread', r.data)).catch(() => {})
}
