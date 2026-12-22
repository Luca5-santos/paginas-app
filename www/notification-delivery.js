/* Adapts platform notification APIs without treating a preference or an accepted
   schedule as evidence that a notification was displayed. */
(function (scope) {
  'use strict';
  function permissionState(value) {
    return value === 'granted' ? 'granted' :
      value === 'denied' ? 'denied' :
      ['prompt', 'prompt-with-rationale', 'default'].includes(value) ? 'prompt' : 'unknown';
  }
  async function platformState(plugin, webNotification) {
    if (!plugin) return webNotification ? permissionState(webNotification.permission) : 'unsupported';
    try {
      const state = permissionState((await plugin.checkPermissions()).display);
      if (state !== 'granted') return state;
      if (typeof plugin.areEnabled === 'function' && (await plugin.areEnabled()).value === false) return 'denied';
      return 'granted';
    } catch (_) { return 'unknown'; }
  }
  function isReminderId(id) {
    const offset = id - 1000;
    return id === 900 || (Number.isInteger(id) && offset >= 0 && offset < 140 && offset % 10 < 4);
  }
  function scheduleAccepted(result, desired) {
    if (!Array.isArray(result?.notifications)) return false;
    const returned = new Set(result.notifications.map(item => item.id));
    return desired.length > 0 && desired.every(x => returned.has(x.id));
  }
  const api = { permissionState, platformState, isReminderId, scheduleAccepted };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else scope.notificationDelivery = api;
})(typeof window === 'undefined' ? null : window);
