/**
 * Picks the relay socket that should receive translated call audio.
 *
 * Each participant owns one Gemini session, so its output belongs to the other
 * participant. Returning null drops the frame instead of echoing the speaker's
 * own voice back to them. A standalone interpreter has no call id and plays
 * locally.
 */
export function selectTranslationTarget({
  session,
  clientWs,
  activeCallId,
  isOpen,
}) {
  let target = null;
  if (session) {
    target = session.clientWs === clientWs ? session.calleeWs : session.clientWs;
  }

  if ((!target || !isOpen(target)) && !activeCallId) {
    target = clientWs;
  }

  if (!target || !isOpen(target)) return null;
  return target;
}
