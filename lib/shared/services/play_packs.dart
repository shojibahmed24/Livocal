/// The three official minute packs sold through Google Play.
///
/// Product ids are Play Console consumable in-app products and stay fixed.
/// Minutes and prices are configured on the backend and fetched by the app;
/// the values here are only a launch fallback for legacy callers.
class PlayPack {
  final String packId;
  final String productId;
  final int minutes;

  const PlayPack({
    required this.packId,
    required this.productId,
    required this.minutes,
  });
}

class PlayPacks {
  PlayPacks._();

  static const List<PlayPack> all = <PlayPack>[
    PlayPack(
      packId: 'starter_60',
      productId: 'livocal_minutes_60',
      minutes: 60,
    ),
    PlayPack(
      packId: 'pro_180',
      productId: 'livocal_minutes_180',
      minutes: 180,
    ),
    PlayPack(
      packId: 'agency_500',
      productId: 'livocal_minutes_500',
      minutes: 500,
    ),
  ];

  static PlayPack? byProductId(String productId) {
    for (final pack in all) {
      if (pack.productId == productId) return pack;
    }
    return null;
  }

  static PlayPack? byPackId(String packId) {
    for (final pack in all) {
      if (pack.packId == packId) return pack;
    }
    return null;
  }
}
