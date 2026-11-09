/** Trình duyệt đang có mạng hay không; môi trường không có `navigator` coi như có mạng. */
export function isOnline() {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}
