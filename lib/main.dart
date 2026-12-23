import 'dart:async';
import 'dart:io';
import 'dart:ui';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:firebase_auth/firebase_auth.dart' as auth;
import 'package:flutter/material.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:firebase_app_check/firebase_app_check.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_crashlytics/firebase_crashlytics.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:livocal/shared/repositories/push_notifications.dart';
import 'package:livocal/shared/repositories/wallet_repository.dart';
import 'package:livocal/shared/services/play_billing_service.dart';
import 'package:livocal/features/auth/data/repositories/auth_repository.dart';
import 'package:livocal/shared/repositories/isar_db.dart';
import 'package:livocal/shared/utils/abc.dart';
import 'package:livocal/shared/utils/app_version.dart';
import 'package:livocal/shared/utils/shared_pref.dart';
import 'package:livocal/shared/utils/storage_paths.dart';
import 'features/auth/views/welcome.dart';

import 'features/home/views/base.dart';
import 'package:livocal/shared/widgets/app_auth_guard.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'firebase_options.dart';

import 'package:livocal/features/calls/services/gemini_live_translator.dart';
import 'package:livocal/features/calls/services/translation_capabilities.dart';
import 'package:livocal/features/freelancer/services/reminder_router.dart';
import 'package:livocal/features/freelancer/services/reminder_service.dart';
import 'package:livocal/features/settings/services/block_service.dart';
import 'package:livocal/shared/constants/app_config.dart';
import 'package:livocal/shared/services/native_channel.dart';
import 'package:livocal/shared/services/analytics_service.dart';
import 'package:livocal/shared/services/app_check_service.dart';
import 'package:livocal/shared/services/security_service.dart';
import 'package:livocal/shared/services/pinned_tls.dart';
import 'package:livocal/shared/utils/navigator_key.dart';
import 'package:livocal/features/freelancer/services/deep_link_service.dart';
import 'package:livocal/theme/theme.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  if (kReleaseMode) {
    // Never leak transcripts, tokens, URLs or error bodies to release logs.
    debugPrint = (String? message, {int? wrapWidth}) {};
  }

  await PinnedTls.init();
  HttpOverrides.global = PinnedHttpOverrides();

  ErrorWidget.builder = (details) => CustomErrorWidget(details: details);

  try {
    await Firebase.initializeApp(
      options: DefaultFirebaseOptions.currentPlatform,
    );

    // Register top-level FCM background handler before runApp
    // Ensures incoming CallKit ringing and background chat sync work when app is killed
    try {
      FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);
    } catch (fcmErr) {
      debugPrint("FCM background handler registration error: $fcmErr");
    }

    // Pass all uncaught "fatal" errors from the framework to Crashlytics
    FlutterError.onError = (errorDetails) {
      FlutterError.dumpErrorToConsole(errorDetails);
      FirebaseCrashlytics.instance.recordFlutterFatalError(errorDetails);
    };

    // Pass all uncaught asynchronous errors that aren't handled by the Flutter framework to Crashlytics
    PlatformDispatcher.instance.onError = (error, stack) {
      FirebaseCrashlytics.instance.recordError(error, stack, fatal: true);
      return true;
    };
  } catch (e, st) {
    debugPrint("Firebase init error: $e\n$st");
  }

  // Local prefs are needed synchronously by the very first screens.
  try {
    await SharedPref.init();
  } catch (e, st) {
    debugPrint("SharedPref init error: $e\n$st");
  }

  // Paint the first frame now; the rest of the bootstrap (App Check network
  // call, secure storage, Isar, notifications, relay warm-up) runs afterwards.
  ReminderService.onOpenPayload = ReminderRouter.handle;
  runApp(
    const ProviderScope(
      child: Livocal(),
    ),
  );

  unawaited(DeepLinkService.init());
  unawaited(_warmUpRelay());
  unawaited(_bootstrapDeferred());
}

Future<void> _safeBootstrap(Future<void> Function() task, String label) async {
  try {
    await task();
  } catch (e, st) {
    debugPrint('[Bootstrap] $label failed: $e\n$st');
  }
}

Future<void> _bootstrapDeferred() async {
  // Let the first frame and any immediate navigation settle first.
  await Future<void>.delayed(const Duration(milliseconds: 120));
  unawaited(ReminderService.consumeLaunchPayload());

  // Firebase App Check is ON for release builds. Debug builds opt in with
  //   flutter run --dart-define=ENABLE_APP_CHECK=true
  // after registering the debug token in Firebase Console → App Check.
  // Release can be temporarily disabled with DISABLE_APP_CHECK=true.
  const bool appCheckEnabled = kReleaseMode
      ? !bool.fromEnvironment('DISABLE_APP_CHECK')
      : bool.fromEnvironment('ENABLE_APP_CHECK');
  if (appCheckEnabled) {
    await _safeBootstrap(() async {
      await FirebaseAppCheck.instance.activate(
        providerAndroid: kDebugMode
            ? const AndroidDebugProvider()
            : const AndroidPlayIntegrityProvider(),
        providerApple: kDebugMode
            ? const AppleDebugProvider()
            : const AppleDeviceCheckProvider(),
      );
      AppCheckService.markActivated();
    }, 'app check');
  }

  await _safeBootstrap(
    () async => FirebaseCrashlytics.instance
        .setCrashlyticsCollectionEnabled(!kDebugMode),
    'crashlytics',
  );
  await _safeBootstrap(AnalyticsService.init, 'analytics');
  SecurityService.isRooted().then((rooted) {
    if (!rooted) return;
    AnalyticsService.log('rooted_device');
    FirebaseCrashlytics.instance.log('Root/Magisk signal detected');
  });

  // Independent, local-only work in parallel.
  await Future.wait([
    _safeBootstrap(GeminiLiveTranslator.initSecureStorage, 'secure storage'),
    _safeBootstrap(AppVersion.load, 'app version'),
    _safeBootstrap(DeviceStorage.init, 'device storage'),
    _safeBootstrap(
      TranslationCapabilities.instance.init,
      'translation capabilities',
    ),
  ]);

  // Fire-and-forget refresh after the persisted cache loads so signed-in
  // launches pick up the active relay provider's latest language set. Signed
  // out or offline launches resolve to false and never fail bootstrap.
  unawaited(
    TranslationCapabilities.instance.refresh().catchError((Object e) {
      debugPrint('[Bootstrap] translation capabilities refresh failed: $e');
      return false;
    }),
  );

  // App-scoped Play purchase recovery: verifies and consumes purchases even
  // when the recharge sheet was closed or the app was restarted mid-payment.
  if (PlayBillingService.enabled) {
    unawaited(
      PlayBillingService.instance.start(
        onVerify: (purchase) async {
          final result = await WalletRepository().verifyPlayPurchase(
            productId: purchase.productID,
            purchaseToken: purchase.verificationData.serverVerificationData,
          );
          return PlayCreditOutcome(
            credited: result.success,
            alreadyCredited: result.alreadyCredited,
            minutes: result.minutes,
            message: result.message,
          );
        },
      ),
    );
  }

  unawaited(BlockService.syncFromFirestore());
  NativeChannel.createNotificationChannels();

  await _safeBootstrap(() async {
    await IsarDb.init();
    await IsarDb.purgeDisappearingMessages();
    await ReminderService.refreshDailyDigest();
  }, 'isar');

  // Render free instances cold-start in 10-30s. Wake the relay while the user
  // is still on the login/home screen so the first translated call does not
  // pay the cold-start penalty (and fail its 15s connect timeout).
}

Future<void> _warmUpRelay() async {
  try {
    // Pick the custom domain when it answers, otherwise the Render host.
    await AppConfig.resolveRelay();
    await http
        .get(Uri.parse('${AppConfig.relayHttpBaseUrl}/health'))
        .timeout(const Duration(seconds: 8));
  } catch (e) {
    debugPrint('Relay warm-up skipped: $e');
  }
}

class Livocal extends ConsumerStatefulWidget {
  const Livocal({super.key});

  @override
  ConsumerState<Livocal> createState() => _LivocalState();
}

class _LivocalState extends ConsumerState<Livocal> with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      // Whenever the user unlocks or resumes the app, immediately purge expired disappearing messages
      IsarDb.purgeDisappearingMessages();
    }
  }

  @override
  Widget build(BuildContext context) {
    final themeMode = ref.watch(themeModeProvider);
    final locale = ref.watch(appLocaleProvider);
    return MaterialApp(
      navigatorKey: appNavigatorKey,
      title: "Livocal",
      initialRoute: '/',
      theme: ref.read(lightThemeProvider),
      darkTheme: ref.read(darkThemeProvider),
      themeMode: themeMode,
      locale: locale,
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      supportedLocales: const [
        Locale('en'),
        Locale('bn'),
        Locale('hi'),
        Locale('ar'),
        Locale('es'),
        Locale('fr'),
        Locale('de'),
      ],
      debugShowCheckedModeBanner: false,
      home: StreamBuilder<auth.User?>(
        stream: ref.read(authRepositoryProvider).auth.authStateChanges(),
        builder: (BuildContext context, snapshot) {
          final firebaseUser = snapshot.data;
          if (firebaseUser == null) {
            return const WelcomePage();
          }
          final user = getCurrentUser();
          if (user != null && user.id == firebaseUser.uid) {
            return AppAuthGuard(
              child: HomePage(user: user),
            );
          }
          return const WelcomePage();
        },
      ),
    );
  }
}

class CustomErrorWidget extends StatelessWidget {
  final FlutterErrorDetails details;

  const CustomErrorWidget({
    super.key,
    required this.details,
  });

  @override
  Widget build(BuildContext context) {
    debugPrint(
        "🔴 CustomErrorWidget caught: ${details.exceptionAsString()}\n${details.stack}");
    final colorTheme = Theme.of(context).custom.colorTheme;

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const SizedBox(
                height: 25,
              ),
              Container(
                width: 100,
                height: 100,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(150),
                  color: colorTheme.appBarColor,
                ),
                child: Icon(
                  Icons.error_outline_rounded,
                  color: Colors.red[400],
                  size: 50,
                ),
              ),
              const SizedBox(
                height: 25,
              ),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12.0,
                  ),
                  child: Container(
                    decoration: BoxDecoration(
                      color: colorTheme.appBarColor,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 12.0,
                      ),
                      child: ListView(
                        children: [
                          const SizedBox(
                            height: 20.0,
                          ),
                          Text(
                            'OOPS!',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 20.0,
                              color: Colors.red[400],
                            ),
                          ),
                          const SizedBox(
                            height: 20.0,
                          ),
                          Text(
                            details.toString(),
                            textAlign: TextAlign.start,
                            style: TextStyle(
                              fontSize: 12.0,
                              color: colorTheme.blueColor,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
