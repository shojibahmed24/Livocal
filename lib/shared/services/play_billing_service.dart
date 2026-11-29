import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:in_app_purchase/in_app_purchase.dart';

/// Google Play Billing scaffold for minute packs.
///
/// The store listing and the paid developer account are not live yet, so the
/// feature stays behind `--dart-define=PLAY_BILLING_ENABLED=true`. When the
/// account is ready, add the product IDs in Play Console, flip the flag, and
/// wire the server verification endpoint before crediting any minutes.
class PlayBillingService {
  PlayBillingService();

  static const bool enabled = bool.fromEnvironment(
    'PLAY_BILLING_ENABLED',
    defaultValue: false,
  );

  /// Keep these in sync with Play Console and the backend minute packs.
  static const Set<String> productIds = <String>{
    'livocal_minutes_60',
    'livocal_minutes_150',
    'livocal_minutes_400',
  };

  final InAppPurchase _iap = InAppPurchase.instance;
  StreamSubscription<List<PurchaseDetails>>? _subscription;

  Future<bool> isAvailable() async {
    if (!enabled) return false;
    try {
      return await _iap.isAvailable();
    } catch (e) {
      debugPrint('[PlayBilling] isAvailable error: $e');
      return false;
    }
  }

  Future<List<ProductDetails>> loadProducts() async {
    if (!enabled) return const <ProductDetails>[];
    try {
      final response = await _iap.queryProductDetails(productIds);
      if (response.error != null) {
        debugPrint('[PlayBilling] query error: ${response.error}');
      }
      return response.productDetails;
    } catch (e) {
      debugPrint('[PlayBilling] loadProducts error: $e');
      return const <ProductDetails>[];
    }
  }

  /// Starts the Play purchase sheet. The caller must send the returned
  /// purchase to the backend for verification before crediting minutes.
  Future<bool> buy(ProductDetails product) async {
    if (!enabled) return false;
    try {
      return await _iap.buyConsumable(
        purchaseParam: PurchaseParam(productDetails: product),
        autoConsume: false,
      );
    } catch (e) {
      debugPrint('[PlayBilling] buy error: $e');
      return false;
    }
  }

  /// Listens for purchases. Complete the purchase only after the backend has
  /// verified it; otherwise Play refunds/reverses the transaction.
  void listen(Future<void> Function(PurchaseDetails) onVerified) {
    if (!enabled) return;
    _subscription?.cancel();
    _subscription = _iap.purchaseStream.listen((purchases) async {
      for (final purchase in purchases) {
        if (purchase.status == PurchaseStatus.purchased ||
            purchase.status == PurchaseStatus.restored) {
          await onVerified(purchase);
        }
        if (purchase.pendingCompletePurchase) {
          await _iap.completePurchase(purchase);
        }
      }
    }, onError: (Object error) {
      debugPrint('[PlayBilling] purchaseStream error: $error');
    });
  }

  void dispose() {
    _subscription?.cancel();
    _subscription = null;
  }
}
