/** True only while a recipient's stored mute is active. untilMs=0 means always. */
export function isMuteActive(muteData, nowMs = Date.now()) {
  if (!muteData || muteData.muted !== true) return false;
  const until = Number(muteData.untilMs || 0);
  if (Number.isFinite(until) && until > 0 && until <= Number(nowMs)) {
    return false;
  }
  return true;
}
