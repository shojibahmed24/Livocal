import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:qr_flutter/qr_flutter.dart';

import 'package:livocal/shared/constants/app_config.dart';
import 'package:livocal/shared/services/app_check_service.dart';
import 'package:livocal/shared/services/screen_security.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/utils/user_error.dart';

/// Authenticator-app (TOTP) enrollment and disable screen. Secrets live only
/// in the relay's server-only account_security collection.
class TwoFactorSettingsScreen extends StatefulWidget {
  const TwoFactorSettingsScreen({super.key});

  @override
  State<TwoFactorSettingsScreen> createState() =>
      _TwoFactorSettingsScreenState();
}

class _TwoFactorSettingsScreenState extends State<TwoFactorSettingsScreen> {
  bool _loading = true;
  bool _busy = false;
  bool _enabled = false;
  String? _otpauthUrl;
  String? _secret;
  String? _error;
  final _code = TextEditingController();

  String _t(String key) =>
      AppStrings.get(key, Localizations.localeOf(context).languageCode);

  @override
  void initState() {
    super.initState();
    ScreenSecurity.enable();
    _loadStatus();
  }

  @override
  void dispose() {
    ScreenSecurity.disable();
    _code.dispose();
    super.dispose();
  }

  Future<String?> _token() async {
    return await FirebaseAuth.instance.currentUser?.getIdToken();
  }

  Future<Map<String, dynamic>> _request(
    String method,
    String url, {
    Map<String, dynamic>? body,
  }) async {
    final token = await _token();
    if (token == null) throw StateError('auth');
    final headers = await AppCheckService.withAppCheck({
      'Content-Type': 'application/json',
      'Authorization': 'Bearer $token',
    });
    final response = method == 'GET'
        ? await http.get(Uri.parse(url), headers: headers).timeout(
              const Duration(seconds: 20),
            )
        : await http
            .post(
              Uri.parse(url),
              headers: headers,
              body: jsonEncode(body ?? const {}),
            )
            .timeout(const Duration(seconds: 20));
    final data = jsonDecode(response.body);
    if (response.statusCode != 200) {
      throw StateError(
        data is Map ? (data['error'] ?? 'HTTP ${response.statusCode}').toString() : 'HTTP',
      );
    }
    return data is Map<String, dynamic> ? data : <String, dynamic>{};
  }

  Future<void> _loadStatus() async {
    try {
      final data = await _request('GET', AppConfig.twoFactorStatusUrl);
      if (!mounted) return;
      setState(() {
        _enabled = data['enabled'] == true;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = friendlyError(
        e,
        fallback: 'Could not load two-factor status. Please try again.',
      );
      });
    }
  }

  Future<void> _setup() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final data = await _request('POST', AppConfig.twoFactorSetupUrl);
      setState(() {
        _otpauthUrl = data['otpauthUrl']?.toString();
        _secret = data['secret']?.toString();
      });
    } catch (e) {
      setState(() => _error = friendlyError(
            e,
            fallback: 'Could not start two-factor setup. Please try again.',
          ));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _enable() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final data = await _request(
        'POST',
        AppConfig.twoFactorEnableUrl,
        body: {'code': _code.text.trim()},
      );
      final codes = (data['recoveryCodes'] as List?)
              ?.map((e) => e.toString())
              .toList() ??
          const <String>[];
      if (!mounted) return;
      setState(() => _enabled = true);
      if (codes.isNotEmpty) {
        await showDialog<void>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: Text(AppStrings.get(
                'saveRecoveryCodes', Localizations.localeOf(ctx).languageCode)),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(AppStrings.get(
                      'recoveryCodesHint',
                      Localizations.localeOf(ctx).languageCode)),
                  const SizedBox(height: 12),
                  SelectableText(codes.join('\n')),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () {
                  Clipboard.setData(ClipboardData(text: codes.join('\n')));
                  Navigator.pop(ctx);
                },
                child: Text(AppStrings.get(
                    'copyAll', Localizations.localeOf(ctx).languageCode)),
              ),
              TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: Text(AppStrings.get(
                    'ok', Localizations.localeOf(ctx).languageCode)),
              ),
            ],
          ),
        );
      }
    } catch (e) {
      setState(() => _error = friendlyError(
            e,
            fallback: 'Two-factor update failed. Please try again.',
          ));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _disable() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await _request(
        'POST',
        AppConfig.twoFactorDisableUrl,
        body: {'code': _code.text.trim()},
      );
      if (!mounted) return;
      setState(() {
        _enabled = false;
        _otpauthUrl = null;
        _secret = null;
        _code.clear();
      });
    } catch (e) {
      setState(() => _error = friendlyError(
            e,
            fallback: 'Two-factor update failed. Please try again.',
          ));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(_t('twoFactorAuthentication'))),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          if (_loading)
            const Center(child: CircularProgressIndicator())
          else if (_enabled) ...[
            Text(
              _t('twoFactorEnabledIntro'),
              style: const TextStyle(fontSize: 14, height: 1.5),
            ),
            const SizedBox(height: 16),
            TextField(
              controller: _code,
              keyboardType: TextInputType.text,
              textCapitalization: TextCapitalization.characters,
              maxLength: 12,
              decoration: InputDecoration(
                labelText: _t('authenticatorOrRecovery'),
                border: const OutlineInputBorder(),
                counterText: '',
              ),
            ),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _busy ? null : _disable,
              child: Text(_t('disable2fa')),
            ),
          ] else if (_otpauthUrl == null) ...[
            Text(
              _t('twoFactorIntro'),
              style: const TextStyle(fontSize: 14, height: 1.5),
            ),
            const SizedBox(height: 20),
            FilledButton(
              onPressed: _busy ? null : _setup,
              child: Text(_t('setUpAuthenticator')),
            ),
          ] else ...[
            Center(
              child: QrImageView(
                data: _otpauthUrl!,
                size: 220,
                backgroundColor: Colors.white,
              ),
            ),
            const SizedBox(height: 12),
            if (_secret != null)
              SelectableText(
                '${_t('manualKey')} $_secret',
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 12),
              ),
            const SizedBox(height: 16),
            TextField(
              controller: _code,
              keyboardType: TextInputType.text,
              textCapitalization: TextCapitalization.characters,
              maxLength: 12,
              decoration: InputDecoration(
                labelText: _t('authenticatorCode'),
                border: const OutlineInputBorder(),
                counterText: '',
              ),
            ),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _busy ? null : _enable,
              child: Text(_t('verifyAndEnable')),
            ),
          ],
          if (_error != null) ...[
            const SizedBox(height: 14),
            Text(_error!, style: const TextStyle(color: Colors.redAccent)),
          ],
        ],
      ),
    );
  }
}
