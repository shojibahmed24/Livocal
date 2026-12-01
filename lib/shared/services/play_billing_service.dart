import 'dart:async';
import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:in_app_purchase/in_app_purchase.dart';
import 'package:livocal/shared/services/play_packs.dart';

/// UI-facing purchase status. The coordinator owns the real purchase stream;
/// screens only observe these events so a purchase is never lost when a sheet
/// closes or the app is restarted.
enum PlayPurchaseEventType {
  pending,
  canceled,
  error,
  credited,
  alreadyCredited,
  failed,
}

class PlayPurchaseEvent {
  final PlayPurchaseEventType type;
  final int minutes;
  final String? message;

  const PlayPurchaseEvent(this.type, {this.minutes = 0, this.message});
}

/// Result returned by the app-level verifier callback.
class PlayCreditOutcome {
  final bool credited;
  final bool alreadyCredited;
  final int minutes;
  final String? message;

  const PlayCreditOutcome({
    required this.credited,
    this.alreadyCredited = false,
    this.minutes = 0,
    this.message,
  });
}

/// Google Play Billing for minute packs.
///
/// The store listing and the paid developer account are not live yet, so the
/// feature stays behind `--dart-define=PLAY_BILLING_ENABLED=true`. The instance
/// is app-scoped: [start] installs one purchase listener and calls
/// `restorePurchases` so a purchase confirmed after the sheet closed (or while
/// the app was killed) is still verified, credited and consumed.
class PlayBillingService {
  PlayBillingService._();

  static final PlayBillingService instance = PlayBillingService._();

  static const bool _flag = bool.fromEnvironment(
    'PLAY_BILLING_ENABLED',
    defaultValue: false,
  );

  /// Play Billing is Android-only for this flow. An iOS receipt must never be
  /// posted to the Play verification endpoint.
  static bool get enabled =>
      _flag && defaultTargetPlatform == TargetPlatform.android;

  /// Keep these in sync with Play Console and the backend minute packs.
  static final Set<String> productIds =
      PlayPacks.all.map((pack) => pack.productId).toSet();

  final InAppPurchase _iap = InAppPurchase.instance;
  final StreamController<PlayPurchaseEvent> _events =
      StreamController<PlayPurchaseEvent>.broadcast();
  StreamSubscription<List<PurchaseDetails>>? _subscription;
  bool _started = false;

  Stream<PlayPurchaseEvent> get events => _events.stream;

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
  /// One-way account id sent to Play so a token cannot be credited to a
  /// different Livocal account. The server computes the same SHA-256.
  static String? get _accountIdHash {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null || uid.isEmpty) return null;
    return sha256.convert(utf8.encode(uid)).toString();
  }

  Future<bool> buy(ProductDetails product) async {
    if (!enabled) return false;
    try {
      return await _iap.buyConsumable(
        purchaseParam: PurchaseParam(
          productDetails: product,
          applicationUserName: _accountIdHash,
        ),
        autoConsume: false,
      );
    } catch (e) {
      debugPrint('[PlayBilling] buy error: $e');
      return false;
    }
  }

  /// App-wide listener. Call once after Firebase is ready.
  ///
  /// [onVerify] must verify the purchase with the backend and return a
  /// [PlayCreditOutcome]. The purchase is completed (acknowledged/consumed)
  /// only when the backend credited it.
  Future<void> start({
    required Future<PlayCreditOutcome> Function(PurchaseDetails) onVerify,
  }) async {
    if (!enabled || _started) return;
    _started = true;

    _subscription = _iap.purchaseStream.listen((purchases) async {
      for (final purchase in purchases) {
        _emitStatus(purchase);
        if (purchase.status == PurchaseStatus.purchased ||
            purchase.status == PurchaseStatus.restored) {
          PlayCreditOutcome outcome;
          try {
            outcome = await onVerify(purchase);
          } catch (e) {
            debugPrint('[PlayBilling] verify error: $e');
            outcome = const PlayCreditOutcome(
              credited: false,
              message: 'Purchase verification failed.',
            );
          }
          if (outcome.credited) {
            _events.add(
              PlayPurchaseEvent(
                outcome.alreadyCredited
                    ? PlayPurchaseEventType.alreadyCredited
                    : PlayPurchaseEventType.credited,
                minutes: outcome.minutes,
              ),
            );
            if (purchase.pendingCompletePurchase) {
              try {
                await _iap.completePurchase(purchase);
              } catch (e) {
                debugPrint('[PlayBilling] completePurchase error: $e');
              }
            }
          } else {
            _events.add(
              PlayPurchaseEvent(
                PlayPurchaseEventType.failed,
                message: outcome.message,
              ),
            );
          }
        }
      }
    }, onError: (Object error) {
      debugPrint('[PlayBilling] purchaseStream error: $error');
      _events.add(
        PlayPurchaseEvent(
          PlayPurchaseEventType.error,
          message: '$error',
        ),
      );
    });

    // Android does not replay owned purchases on subscribe; restore delivers
    // them so a purchase interrupted by a sheet close or app kill is recovered.
    try {
      await _iap.restorePurchases();
    } catch (e) {
      debugPrint('[PlayBilling] restorePurchases error: $e');
    }
  }

  void _emitStatus(PurchaseDetails purchase) {
    switch (purchase.status) {
      case PurchaseStatus.pending:
        _events.add(const PlayPurchaseEvent(PlayPurchaseEventType.pending));
        break;
      case PurchaseStatus.canceled:
        _events.add(const PlayPurchaseEvent(PlayPurchaseEventType.canceled));
        break;
      case PurchaseStatus.error:
        _events.add(
          PlayPurchaseEvent(
            PlayPurchaseEventType.error,
            message: purchase.error?.message,
          ),
        );
        break;
      default:
        break;
    }
  }

  /// Test-only teardown; the app uses the singleton for its whole lifetime.
  @visibleForTesting
  void dispose() {
    _subscription?.cancel();
    _subscription = null;
    _started = false;
  }
}
