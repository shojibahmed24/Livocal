/// Converts low-level exceptions into safe, user-facing messages.
///
/// Raw exception strings can contain backend response bodies, Firestore paths
/// or stack details. UI code should show one of these fixed messages instead.
String friendlyError(
  Object? error, {
  String fallback = 'Something went wrong. Please try again.',
}) {
  final text = error?.toString().toLowerCase() ?? '';
  if (text.isEmpty) return fallback;
  if (text.contains('timeoutexception') ||
      text.contains('timed out') ||
      text.contains('timeout')) {
    return 'The request timed out. Please check your connection and try again.';
  }
  if (text.contains('socketexception') ||
      text.contains('failed host lookup') ||
      text.contains('network') ||
      text.contains('connection reset')) {
    return 'No internet connection. Please try again.';
  }
  if (text.contains('permission-denied') ||
      text.contains('permission denied') ||
      text.contains('403')) {
    return 'You do not have permission to do that.';
  }
  if (text.contains('unauthenticated') ||
      text.contains('unauthorized') ||
      text.contains('401')) {
    return 'Please sign in again and try once more.';
  }
  if (text.contains('not-found') || text.contains('not found')) {
    return 'That item could not be found.';
  }
  if (text.contains('unavailable') ||
      text.contains('service_unavailable') ||
      text.contains('503')) {
    return 'The service is temporarily unavailable. Please try again shortly.';
  }
  if (text.contains('too many') ||
      text.contains('rate limit') ||
      text.contains('rate_limit') ||
      text.contains('429')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  return fallback;
}
