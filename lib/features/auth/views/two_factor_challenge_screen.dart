import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'package:livocal/features/auth/domain/auth_service.dart';
import 'package:livocal/shared/services/screen_security.dart';
import 'package:livocal/shared/utils/app_localizations.dart';

/// Second login step for accounts with authenticator-app 2FA enabled.
/// Pops with `true` after Firebase sign-in so the verification screen can
/// continue its normal new-user/home routing.
class TwoFactorChallengeScreen extends ConsumerStatefulWidget {
  final String challengeId;
  final String phone;
  const TwoFactorChallengeScreen({
    super.key,
    required this.challengeId,
    required this.phone,
  });

  @override
  ConsumerState<TwoFactorChallengeScreen> createState() =>
      _TwoFactorChallengeScreenState();
}

class _TwoFactorChallengeScreenState
    extends ConsumerState<TwoFactorChallengeScreen> {
  final _code = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    ScreenSecurity.enable();
  }

  @override
  void dispose() {
    ScreenSecurity.disable();
    _code.dispose();
    super.dispose();
  }

  Future<void> _verify() async {
    final code = _code.text.trim();
    if (code.length < 6) {
      setState(() => _error = AppStrings.tr(ref, 'invalidCode'));
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    final ok = await ref
        .read(authControllerProvider)
        .verifyTwoFactor(widget.challengeId, code);
    if (!mounted) return;
    if (ok) {
      Navigator.of(context).pop(true);
      return;
    }
    setState(() {
      _busy = false;
      _error = AppStrings.tr(ref, 'invalidCode');
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(AppStrings.tr(ref, 'twoFactorAuthentication')),
      ),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text(
            widget.phone,
            style: const TextStyle(fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 8),
          Text(
            AppStrings.tr(ref, 'authCodeHint'),
            style: const TextStyle(fontSize: 14, height: 1.5),
          ),
          const SizedBox(height: 20),
          TextField(
            controller: _code,
            enabled: !_busy,
            keyboardType: TextInputType.text,
            textCapitalization: TextCapitalization.characters,
            maxLength: 12,
            decoration: InputDecoration(
              labelText: AppStrings.tr(ref, 'authenticatorOrRecovery'),
              border: const OutlineInputBorder(),
              counterText: '',
            ),
          ),
          if (_error != null) ...[
            const SizedBox(height: 10),
            Text(_error!, style: const TextStyle(color: Colors.redAccent)),
          ],
          const SizedBox(height: 20),
          FilledButton(
            onPressed: _busy ? null : _verify,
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
