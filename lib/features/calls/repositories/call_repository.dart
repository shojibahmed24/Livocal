import 'dart:async';
import 'package:flutter/foundation.dart';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart' as fb;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:livocal/features/calls/models/call_language.dart';
import 'package:livocal/features/calls/models/call_model.dart';
import 'package:livocal/shared/utils/phone_normalizer.dart';
import 'package:livocal/shared/utils/shared_pref.dart';

final callRepositoryProvider = Provider<CallRepository>((ref) {
  return CallRepository(firestore: FirebaseFirestore.instance);
});

class PeerTranslationSettings {
  final bool isTranslationEnabled;
  final String myLangCode;
  final String peerLangCode;

  const PeerTranslationSettings({
    required this.isTranslationEnabled,
    required this.myLangCode,
    required this.peerLangCode,
  });

  bool get isSameLanguage =>
      CallLanguageRegistry.isSameLanguageFamily(myLangCode, peerLangCode);

  bool get isEffectivelyTranslated => isTranslationEnabled && !isSameLanguage;
}

class CallRepository {
  static const String prefMyLang = 'call_my_preferred_lang_code';
  static const String prefHasExplicitLang = 'call_has_explicit_lang_code';
  static const String prefPeerLang = 'call_peer_preferred_lang_code';
  static const String prefCallHistory = 'call_history_records_v1';

  final FirebaseFirestore? firestore;

  CallRepository({this.firestore});

  static bool hasExplicitLanguage() =>
      SharedPref.instance.getBool(prefHasExplicitLang) ?? false;

  static String getMyLanguageCode() {
    final saved = SharedPref.instance.getString(prefMyLang);
    if (saved != null && saved.isNotEmpty) {
      return CallLanguageRegistry.normalizeCode(saved);
    }
    // Dynamic system locale resolution instead of hardcoded 'bn' trap
    return CallLanguageRegistry.normalizeCode(
      CallLanguageRegistry.getDeviceLocaleCode(),
    );
  }

  /// True when the code has a Gemini Live Translate target.
  static bool isTranslatableLanguage(String code) {
    final normalized = CallLanguageRegistry.normalizeCode(code).toLowerCase();
    if (normalized.isEmpty) return false;
    final base = normalized.split('-').first;
    return CallLanguageRegistry.translatableLanguages.any(
      (language) =>
          language.code.toLowerCase() == normalized ||
          language.bcp47.toLowerCase() == normalized ||
          language.code.toLowerCase() == base ||
          language.bcp47.toLowerCase() == base,
    );
  }

  /// Existing users must confirm a supported spoken language before a call.
  static bool needsSpokenLanguageSetup() {
    if (!hasExplicitLanguage()) return true;
    return !isTranslatableLanguage(getMyLanguageCode());
  }

  static Future<bool> setMyLanguageCode(String code,
      {bool isExplicit = true}) async {
    final canonical = CallLanguageRegistry.normalizeCode(code);
    if (canonical.isEmpty) return false;
    await SharedPref.instance.setString(prefMyLang, canonical);
    await SharedPref.instance.setBool(prefHasExplicitLang, isExplicit);
    try {
      final currentUid = fb.FirebaseAuth.instance.currentUser?.uid;
      if (currentUid != null && currentUid.isNotEmpty) {
        await FirebaseFirestore.instance
            .collection('users')
            .doc(currentUid)
            .set({
          'spokenLanguage': canonical,
          'hasExplicitSpokenLanguage': isExplicit,
          'updatedAt': FieldValue.serverTimestamp(),
        }, SetOptions(merge: true)).timeout(const Duration(seconds: 4));
        return true;
      }
    } catch (e) {
      debugPrint(
          '[CallRepository] Error syncing spokenLanguage to Firestore: $e');
      return false;
    }
    return true;
  }

  static String getPeerLanguageCode() =>
      SharedPref.instance.getString(prefPeerLang) ?? 'en';

  static Future<void> setPeerLanguageCode(String code) async =>
      await SharedPref.instance.setString(prefPeerLang, code);

  /// Infers default target language from peer ID/name/phone if known, else falls back to saved peer language.
  static String inferPeerLanguageCode(
    String peerId,
    String peerName, {
    String? phone,
  }) {
    // 1. Check if peer has explicit saved preference in chat_trans_
    final savedPeer = getSavedPeerLang(peerId, peerName, phone: phone);
    if (savedPeer != null && savedPeer.isNotEmpty) return savedPeer;

    // 2. Check phone number prefix / country code (e.g. BD 017..., +880...)
    final candidates = [phone, peerId, peerName].whereType<String>();
    for (final raw in candidates) {
      final clean = raw.replaceAll(RegExp(r'[^0-9+]'), '');
      if (clean.startsWith('+880') ||
          clean.startsWith('880') ||
          RegExp(r'^01[3-9]\d{8}$').hasMatch(clean)) {
        return 'bn'; // Bangladesh
      }
      if (clean.startsWith('+91') ||
          (clean.length == 10 && RegExp(r'^[6-9]\d{9}$').hasMatch(clean))) {
        return 'hi'; // India
      }
      if (clean.startsWith('+966') ||
          clean.startsWith('+971') ||
          clean.startsWith('+965') ||
          clean.startsWith('+974')) {
        return 'ar'; // Gulf / Middle East
      }
      if (clean.startsWith('+34')) return 'es';
      if (clean.startsWith('+33')) return 'fr';
      if (clean.startsWith('+49')) return 'de';
    }

    // 3. Name & ID keywords
    final lowerId = peerId.toLowerCase();
    final lowerName = peerName.toLowerCase();
    if (lowerId.contains('_en_') || lowerName.contains('english')) return 'en';
    if (lowerId.contains('_es_') ||
        lowerName.contains('español') ||
        lowerName.contains('spanish')) return 'es';
    if (lowerId.contains('_ar_') ||
        lowerName.contains('العربية') ||
        lowerName.contains('arabic')) return 'ar';
    final hasBengaliChars = RegExp(r'[\u0980-\u09FF]').hasMatch(peerName);
    if (lowerId.contains('_bn_') ||
        lowerName.contains('বাংলা') ||
        lowerName.contains('bangla') ||
        hasBengaliChars) return 'bn';
    if (lowerId.contains('_hi_') ||
        lowerName.contains('हिन्दी') ||
        lowerName.contains('hindi')) return 'hi';
    if (lowerId.contains('_fr_') ||
        lowerName.contains('français') ||
        lowerName.contains('french')) return 'fr';
    if (lowerId.contains('_de_') ||
        lowerName.contains('deutsch') ||
        lowerName.contains('german')) return 'de';

    return getPeerLanguageCode();
  }

  /// Extracts all candidate keys for looking up peer-specific preferences
  static List<String> getCandidatePrefixes(
    String peerId,
    String peerName, {
    String? phone,
  }) {
    final prefixes = <String>[];
    void add(String? raw) {
      if (raw == null || raw.trim().isEmpty) return;
      final val = raw.trim();
      final p1 = 'chat_trans_$val';
      if (!prefixes.contains(p1)) prefixes.add(p1);
      if (PhoneNormalizer.isSyntheticId(val)) {
        final p2 = 'chat_trans_${val.replaceFirst('phone_', '')}';
        if (!prefixes.contains(p2)) prefixes.add(p2);
      }
      final clean = val.replaceAll(RegExp(r'[^0-9+]'), '');
      if (clean.isNotEmpty) {
        final p3 = 'chat_trans_$clean';
        if (!prefixes.contains(p3)) prefixes.add(p3);
      }
    }

    add(peerId);
    add(phone);
    add(peerName);
    return prefixes;
  }

  /// Reads explicit peer language code if saved in chat_trans_ preferences
  static String? getSavedPeerLang(
    String peerId,
    String peerName, {
    String? phone,
  }) {
    final prefs = SharedPref.instance;
    for (final prefix in getCandidatePrefixes(peerId, peerName, phone: phone)) {
      final lang = prefs.getString('${prefix}_peer_lang');
      if (lang != null && lang.isNotEmpty) return lang;
    }
    return null;
  }

  /// Decides whether a call between two language codes needs AI translation.
  ///
  /// Same language family (bn/bn-IN, zh/zh-TW, pt/pt-PT) is a direct call.
  /// A missing language falls back to translation rather than silently
  /// disabling it.
  static bool resolveCallTranslation(String myLang, String peerLang) {
    final mine = CallLanguageRegistry.normalizeCode(myLang);
    final peer = CallLanguageRegistry.normalizeCode(peerLang);
    if (mine.isEmpty || peer.isEmpty) return true;
    return !CallLanguageRegistry.isSameLanguageFamily(mine, peer);
  }

  /// Fully resolves peer language, my language, and whether translation should be active
  static PeerTranslationSettings getPeerTranslationSettings({
    required String peerId,
    required String peerName,
    String? peerPhone,
    String? explicitMyLang,
    String? explicitPeerLang,
    bool? explicitTranslationEnabled,
  }) {
    final prefs = SharedPref.instance;
    final prefixes = getCandidatePrefixes(peerId, peerName, phone: peerPhone);

    // 1. Resolve translation enabled
    bool? resolvedEnabled = explicitTranslationEnabled;
    if (resolvedEnabled == null) {
      for (final p in prefixes) {
        if (prefs.containsKey('${p}_enabled')) {
          resolvedEnabled = prefs.getBool('${p}_enabled');
          break;
        }
      }
    }

    // 2. Resolve my language
    String? resolvedMy = explicitMyLang;
    if (resolvedMy == null || resolvedMy.isEmpty) {
      for (final p in prefixes) {
        final val = prefs.getString('${p}_my_lang');
        if (val != null && val.isNotEmpty) {
          resolvedMy = val;
          break;
        }
      }
      resolvedMy ??= getMyLanguageCode();
    }

    // 3. Resolve peer language
    String? resolvedPeer = explicitPeerLang;
    if (resolvedPeer == null || resolvedPeer.isEmpty) {
      for (final p in prefixes) {
        final val = prefs.getString('${p}_peer_lang');
        if (val != null && val.isNotEmpty) {
          resolvedPeer = val;
          break;
        }
      }
      resolvedPeer ??=
          inferPeerLanguageCode(peerId, peerName, phone: peerPhone);
    }

    // If both speak the same language family, translation is NOT needed.
    resolvedMy = CallLanguageRegistry.normalizeCode(resolvedMy);
    resolvedPeer = CallLanguageRegistry.normalizeCode(resolvedPeer);
    if (CallLanguageRegistry.isSameLanguageFamily(resolvedMy, resolvedPeer)) {
      resolvedEnabled = false;
    } else {
      resolvedEnabled ??= true;
    }

    return PeerTranslationSettings(
      isTranslationEnabled: resolvedEnabled,
      myLangCode: resolvedMy,
      peerLangCode: resolvedPeer,
    );
  }

  /// Creates call document in Firestore
  Future<bool> createCall(CallSession session) async {
    if (firestore == null) return true;
    try {
      await firestore!
          .collection('calls')
          .doc(session.callId)
          .set(session.toMap())
          .timeout(const Duration(seconds: 5));
      return true;
    } catch (e) {
      debugPrint(
          '[CallRepository] createCall failed for ${session.callId}: $e');
      return false;
    }
  }

  Future<void> updateCallStatus(String callId, CallStateStatus status) async {
    if (firestore == null) return;
    final updates = <String, dynamic>{
      'status': status.value,
    };
    if (status == CallStateStatus.connected) {
      updates['connectedAt'] = DateTime.now().millisecondsSinceEpoch;
    }
    // Firestore can be slow on mobile networks. Retry the terminal status so a
    // hang-up is not lost and the other phone does not stay on a dead call.
    for (var attempt = 0; attempt < 3; attempt++) {
      try {
        await firestore!
            .collection('calls')
            .doc(callId)
            .update(updates)
            .timeout(const Duration(seconds: 3));
        return;
      } catch (e) {
        debugPrint(
            '[CallRepository] updateCallStatus failed for $callId ($status) '
            'attempt ${attempt + 1}/3: $e');
        if (attempt == 2) return;
        await Future<void>.delayed(
          Duration(milliseconds: 400 * (attempt + 1)),
        );
      }
    }
  }

  Future<void> updateCallLanguages(
    String callId, {
    String? callerLangCode,
    String? calleeLangCode,
  }) async {
    if (firestore == null) return;
    try {
      final updates = <String, dynamic>{};
      if (callerLangCode != null) updates['callerLangCode'] = callerLangCode;
      if (calleeLangCode != null) updates['calleeLangCode'] = calleeLangCode;
      if (updates.isEmpty) return;
      await firestore!
          .collection('calls')
          .doc(callId)
          .update(updates)
          .timeout(const Duration(seconds: 3));
    } catch (e) {
      debugPrint('[CallRepository] updateCallLanguages failed for $callId: $e');
    }
  }

  Future<void> sendTranscriptToCall(
    String callId,
    LiveTranscriptEntry entry,
  ) async {
    if (firestore == null) return;
    try {
      final data = entry.toMap();
      // TTL backstop: even if the explicit call-end cleanup fails, Firestore's
      // transcripts TTL policy removes the entry after 24 hours.
      data['expiresAt'] = Timestamp.fromDate(
        DateTime.now().add(const Duration(hours: 24)),
      );
      await firestore!
          .collection('calls')
          .doc(callId)
          .collection('transcripts')
          .doc(entry.id)
          .set(data)
          .timeout(const Duration(seconds: 3));
    } catch (e) {
      debugPrint(
          '[CallRepository] sendTranscriptToCall failed for $callId: $e');
    }
  }

  /// Deletes all stored live-translation transcript entries for a call.
  /// Transcripts are ephemeral call metadata; retaining them after hang-up
  /// conflicts with the app's privacy promise and Play data-safety policy.
  Future<void> deleteCallTranscripts(String callId) async {
    if (firestore == null || callId.isEmpty) return;
    try {
      final collection =
          firestore!.collection('calls').doc(callId).collection('transcripts');
      final snapshot =
          await collection.limit(500).get().timeout(const Duration(seconds: 3));
      if (snapshot.docs.isEmpty) return;
      final batch = firestore!.batch();
      for (final doc in snapshot.docs) {
        batch.delete(doc.reference);
      }
      await batch.commit().timeout(const Duration(seconds: 5));
    } catch (e) {
      debugPrint(
        '[CallRepository] deleteCallTranscripts failed for $callId: $e',
      );
    }
  }

  Stream<CallSession?> watchCallSession(String callId, String ownId) {
    if (firestore == null) return const Stream.empty();
    return firestore!.collection('calls').doc(callId).snapshots().map((snap) {
      if (!snap.exists || snap.data() == null) return null;
      return CallSession.fromMap(snap.data()!, ownId: ownId);
    }).handleError((err) {
      debugPrint('[CallRepository] watchCallSession error for $callId: $err');
      return null;
    });
  }

  Stream<CallSession?> watchIncomingCalls(String ownId, {String? ownPhone}) {
    if (firestore == null) return const Stream.empty();

    final controller = StreamController<CallSession?>.broadcast();
    final List<StreamSubscription> subs = [];
    final seenCallIds = <String>{};

    void processQuery(QuerySnapshot<Map<String, dynamic>> query) {
      if (query.docs.isEmpty) return;
      for (final doc in query.docs) {
        final data = doc.data();
        final session = CallSession.fromMap(data, ownId: ownId);
        final isRinging = session.status == CallStateStatus.dialing ||
            session.status == CallStateStatus.ringing;
        if (!isRinging) continue;
        final ageSec =
            DateTime.now().difference(session.createdAt).inSeconds.abs();
        if (ageSec <= 60 && !seenCallIds.contains(session.callId)) {
          seenCallIds.add(session.callId);
          controller.add(session);
          return;
        }
      }
    }

    // 1. Primary listener: calleeId == ownId (User's Auth UID)
    subs.add(firestore!
        .collection('calls')
        .where('calleeId', isEqualTo: ownId)
        .snapshots()
        .listen(processQuery,
            onError: (e) => debugPrint(
                '[CallRepository] watchIncomingCalls primary error: $e')));

    // Only UID-targeted calls can be authorised by Firestore. Phone-keyed
    // documents (`phone_<number>`) were rejected for every listener, so raw
    // numbers are resolved to a UID before a call is created instead.

    controller.onCancel = () {
      for (final sub in subs) {
        sub.cancel();
      }
    };

    return controller.stream;
  }

  Stream<List<LiveTranscriptEntry>> watchCallTranscripts(
    String callId,
    String ownId,
  ) {
    if (firestore == null) return const Stream.empty();
    return firestore!
        .collection('calls')
        .doc(callId)
        .collection('transcripts')
        .orderBy('timestamp', descending: false)
        .snapshots()
        .map((snap) {
      return snap.docs
          .map((d) => LiveTranscriptEntry.fromMap(d.data(), ownId))
          .toList();
    }).handleError((_) => <LiveTranscriptEntry>[]);
  }

  // --- Local Call History Persistence ---

  List<CallHistoryRecord> getCallHistory() {
    final rawList = SharedPref.instance.getStringList(prefCallHistory);
    if (rawList == null || rawList.isEmpty) {
      return [];
    }
    try {
      return rawList.map((item) => CallHistoryRecord.fromJson(item)).toList();
    } catch (e, st) {
      debugPrint(
          '[CallRepository] getCallHistory deserialization error: $e\n$st');
      return [];
    }
  }

  Future<void> addCallHistoryRecord(CallHistoryRecord record) async {
    final current = getCallHistory();
    current.removeWhere((r) => r.callId == record.callId);
    current.insert(0, record);
    if (current.length > 50) {
      current.removeRange(50, current.length);
    }
    await saveCallHistoryList(current);
  }

  Future<void> clearCallHistory() async {
    await SharedPref.instance.setStringList(prefCallHistory, []);
  }

  Future<void> saveCallHistoryList(List<CallHistoryRecord> list) async {
    await SharedPref.instance.setStringList(
      prefCallHistory,
      list.map((e) => e.toJson()).toList(),
    );
  }
}
