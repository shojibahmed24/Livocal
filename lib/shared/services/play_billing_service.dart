import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:in_app_purchase/in_app_purchase.dart';
import 'package:livocal/shared/services/play_packs.dart';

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
  static final Set<String> productIds =
      PlayPacks.all.map((pack) => pack.productId).toSet();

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

  /// Listens for purchases. Complete a purchase only after the backend has
  /// verified and credited it; otherwise Play refunds/reverses the transaction.
  ///
  /// [onStatus] sees every update (pending, canceled, error) so the UI can stop
  /// its spinner; [onVerify] returns true only when the backend credited it.
  void listen(
    Future<bool> Function(PurchaseDetails) onVerify, {
    void Function(PurchaseDetails)? onStatus,
  }) {
    if (!enabled) return;
    _subscription?.cancel();
    _subscription = _iap.purchaseStream.listen((purchases) async {
      for (final purchase in purchases) {
        onStatus?.call(purchase);
        if (purchase.status == PurchaseStatus.purchased ||
            purchase.status == PurchaseStatus.restored) {
          final credited = await onVerify(purchase);
          if (credited && purchase.pendingCompletePurchase) {
            await _iap.completePurchase(purchase);
          }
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
