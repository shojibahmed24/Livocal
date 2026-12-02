/// A translation minute pack as configured by the backend.
///
/// Prices and minutes are never hardcoded in the app: the recharge sheet
/// reads them from `/api/wallet/deposit-info` so an admin change applies to
/// every client without shipping a new build.
class MinutePack {
  final String id;
  final String name;
  final int baseMinutes;
  final int priceBdt;
  final int priceUsdt;

  const MinutePack({
    required this.id,
    required this.name,
    required this.baseMinutes,
    required this.priceBdt,
    required this.priceUsdt,
  });

  factory MinutePack.fromJson(String id, Map<String, dynamic> json) {
    int readInt(String key, String alias) {
      final value = json[key] ?? json[alias];
      if (value is num) return value.toInt();
      return int.tryParse('$value') ?? 0;
    }

    return MinutePack(
      id: id,
      name: (json['name'] ?? id).toString(),
      baseMinutes: readInt('baseMinutes', 'minutes'),
      priceBdt: readInt('priceBdt', 'bdt'),
      priceUsdt: readInt('priceUsdt', 'usdt'),
    );
  }

  /// Parses the `packs` map returned by the wallet deposit-info endpoint.
  static List<MinutePack> parsePacks(dynamic raw) {
    if (raw is! Map) return const <MinutePack>[];
    final packs = <MinutePack>[];
    raw.forEach((key, value) {
      if (value is Map) {
        packs.add(
          MinutePack.fromJson(
            key.toString(),
            Map<String, dynamic>.from(value),
          ),
        );
      }
    });
    packs.sort((a, b) => a.baseMinutes.compareTo(b.baseMinutes));
    return packs;
  }
}

/// Deposit accounts plus backend-configured minute packs in one response.
class DepositInfoBundle {
  final Map<String, dynamic> depositInfo;
  final List<MinutePack> packs;

  const DepositInfoBundle({
    required this.depositInfo,
    required this.packs,
  });
}
