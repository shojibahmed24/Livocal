/// Pure audience resolver for status privacy; kept free of Firebase imports so
/// it can be unit tested directly.
class StatusAudience {
  StatusAudience._();

  static List<String> resolve({
    required List<String> registeredUids,
    required String privacySetting,
    required List<String> excluded,
    required List<String> only,
    required List<String> blockedIds,
  }) {
    final blocked = blockedIds.toSet();
    final eligible = registeredUids
        .toSet()
        .where((uid) => uid.isNotEmpty && !blocked.contains(uid))
        .toList();
    if (privacySetting == 'except') {
      if (excluded.isEmpty) return const [];
      final excludedSet = excluded.toSet();
      return eligible.where((uid) => !excludedSet.contains(uid)).toList();
    }
    if (privacySetting == 'only') {
      if (only.isEmpty) return const [];
      final onlySet = only.toSet();
      return eligible.where(onlySet.contains).toList();
    }
    return eligible;
  }
}
