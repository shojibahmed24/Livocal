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
  bool _codeSent = false;
  bool _busy = false;
  String? _error;
  String? _e164;

  @override
  void dispose() {
    _phone.dispose();
    _code.dispose();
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
      setState(() => _error = 'Enter a valid phone number with country code.');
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
      setState(() => _error = 'Could not send the code. Please try again.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _changeNumber() async {
    final phone = _e164 ?? _parsePhone();
    final code = _code.text.trim();
    if (phone == null || code.length != 6) {
      setState(() => _error = 'Enter the 6-digit code.');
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
            body: jsonEncode({'newPhone': phone, 'code': code}),
          )
          .timeout(const Duration(seconds: 30));
      if (response.statusCode == 409) {
        throw StateError('phone_in_use');
      }
      if (response.statusCode != 200) {
        throw StateError('change_${response.statusCode}');
      }
      if (!mounted) return;
      showSnackBar(
        context: context,
        content: 'Phone number changed. Please sign in again.',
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
      setState(() {
        _error = e.toString().contains('phone_in_use')
            ? 'That number is already linked to another account.'
            : 'Could not change the number. Check the code and retry.';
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
