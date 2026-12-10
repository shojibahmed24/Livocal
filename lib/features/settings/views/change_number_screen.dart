import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart' hide User;
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;

import 'package:livocal/features/auth/domain/auth_service.dart';
import 'package:livocal/shared/constants/app_config.dart';
import 'package:livocal/shared/services/app_check_service.dart';
import 'package:livocal/shared/models/user.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/utils/phone_normalizer.dart';
import 'package:livocal/shared/utils/snackbars.dart';

/// Verifies an OTP sent to a new number and moves the Firebase sign-in phone
/// to it. The UID stays the same, so chats/calls/wallet data are preserved.
class ChangeNumberScreen extends ConsumerStatefulWidget {
  final User user;
  const ChangeNumberScreen({super.key, required this.user});

  @override
  ConsumerState<ChangeNumberScreen> createState() => _ChangeNumberScreenState();
}

class _ChangeNumberScreenState extends ConsumerState<ChangeNumberScreen> {
  final _phone = TextEditingController();
  final _code = TextEditingController();
  final _password = TextEditingController();
  bool _codeSent = false;
  bool _busy = false;
  String? _error;
  String? _e164;

  @override
  void dispose() {
    _phone.dispose();
    _code.dispose();
    _password.dispose();
    super.dispose();
  }

  String? _parsePhone() {
    final parts = PhoneNormalizer.parse(
      countryCode: '880',
      input: _phone.text,
    );
    return parts?.e164;
  }

  Future<void> _sendCode() async {
    final phone = _parsePhone();
    if (phone == null) {
      setState(() =>
          _error = AppStrings.tr(ref, 'enterValidPhone'));
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
      _e164 = phone;
    });
    try {
      final response = await http
          .post(
            Uri.parse(AppConfig.otpSendUrl),
            headers: await AppCheckService.withAppCheck({
              'Content-Type': 'application/json',
            }),
            body: jsonEncode({'phone': phone}),
          )
          .timeout(const Duration(seconds: 20));
      if (response.statusCode != 200) {
        throw StateError('otp_${response.statusCode}');
      }
      setState(() => _codeSent = true);
      if (mounted) {
        showSnackBar(
          context: context,
          content: AppStrings.tr(ref, 'verifyingNumber'),
          type: SnacBarType.info,
        );
      }
    } catch (e) {
      setState(() => _error = AppStrings.tr(ref, 'couldNotSendCode'));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _changeNumber() async {
    final phone = _e164 ?? _parsePhone();
    final code = _code.text.trim();
    final password = _password.text;
    if (phone == null || code.length != 6) {
      setState(() => _error = AppStrings.tr(ref, 'invalidCode'));
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final token = await FirebaseAuth.instance.currentUser?.getIdToken();
      if (token == null) throw StateError('auth');
      final response = await http
          .post(
            Uri.parse(AppConfig.accountChangeNumberUrl),
            headers: await AppCheckService.withAppCheck({
              'Content-Type': 'application/json',
              'Authorization': 'Bearer $token',
            }),
            body: jsonEncode({
              'newPhone': phone,
              'code': code,
              'currentPassword': password,
              'totpCode': password,
            }),
          )
          .timeout(const Duration(seconds: 30));
      if (response.statusCode == 409) {
        throw StateError('phone_in_use');
      }
      if (response.statusCode == 401) {
        String code = 'REAUTH_REQUIRED';
        try {
          final data = jsonDecode(response.body) as Map<String, dynamic>;
          code = (data['error'] as String?) ?? code;
        } catch (_) {}
        throw StateError(code == 'INVALID_REAUTH'
            ? 'reauth_invalid'
            : 'reauth_required');
      }
      if (response.statusCode == 403) {
        String code = 'SET_PASSWORD_REQUIRED';
        try {
          final data = jsonDecode(response.body) as Map<String, dynamic>;
          code = (data['error'] as String?) ?? code;
        } catch (_) {}
        throw StateError(code == 'SET_PASSWORD_REQUIRED'
            ? 'set_password_required'
            : 'reauth_required');
      }
      if (response.statusCode != 200) {
        throw StateError('change_${response.statusCode}');
      }
      if (!mounted) return;
      showSnackBar(
        context: context,
        content: AppStrings.tr(ref, 'phoneChangedSignIn'),
        type: SnacBarType.info,
      );
      await AuthController.logout(
        context: context,
        ref: ref,
        userId: widget.user.id,
      );
      if (mounted) {
        Navigator.of(context).popUntil((route) => route.isFirst);
      }
    } catch (e) {
      final text = e.toString();
      setState(() {
        if (text.contains('phone_in_use')) {
          _error = AppStrings.tr(ref, 'phoneInUse');
        } else if (text.contains('reauth_invalid')) {
          _error = AppStrings.tr(ref, 'reauthInvalid');
        } else if (text.contains('reauth_required')) {
          _error = AppStrings.tr(ref, 'reauthRequired');
        } else if (text.contains('set_password_required')) {
          _error = AppStrings.tr(ref, 'setPasswordRequired');
        } else {
          _error = AppStrings.tr(ref, 'changeNumberFailed');
        }
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(AppStrings.tr(ref, 'changeNumber')),
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text(
            AppStrings.tr(ref, 'changeNumberDesc'),
            style: const TextStyle(fontSize: 14, height: 1.5),
          ),
          const SizedBox(height: 20),
          TextField(
            controller: _phone,
            enabled: !_codeSent && !_busy,
            keyboardType: TextInputType.phone,
            decoration: InputDecoration(
              labelText: AppStrings.tr(ref, 'enterPhoneNumber'),
              hintText: '+8801XXXXXXXXX',
              border: const OutlineInputBorder(),
            ),
          ),
          if (_codeSent) ...[
            const SizedBox(height: 14),
            TextField(
              controller: _code,
              enabled: !_busy,
              keyboardType: TextInputType.number,
              maxLength: 6,
              decoration: InputDecoration(
                labelText: AppStrings.tr(ref, 'enter6DigitCode'),
                border: const OutlineInputBorder(),
                counterText: '',
              ),
            ),
            const SizedBox(height: 14),
            TextField(
              controller: _password,
              enabled: !_busy,
              obscureText: true,
              decoration: InputDecoration(
                labelText: AppStrings.tr(ref, 'passwordOrCode'),
                border: const OutlineInputBorder(),
              ),
            ),
          ],
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(_error!, style: const TextStyle(color: Colors.redAccent)),
          ],
          const SizedBox(height: 20),
          FilledButton(
            onPressed: _busy ? null : (_codeSent ? _changeNumber : _sendCode),
            child: _busy
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : Text(AppStrings.tr(ref, 'next')),
          ),
        ],
      ),
    );
  }
}
