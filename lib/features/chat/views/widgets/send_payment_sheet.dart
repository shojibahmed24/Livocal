import 'dart:convert';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'package:uuid/uuid.dart';
import 'package:livocal/features/calls/services/gemini_live_translator.dart';
import 'package:livocal/features/calls/views/widgets/minute_recharge_sheet.dart';
import 'package:livocal/shared/constants/app_config.dart';
import 'package:livocal/shared/services/app_check_service.dart';
import 'package:livocal/shared/models/user.dart';
import 'package:livocal/shared/models/user_wallet.dart';
import 'package:livocal/shared/repositories/wallet_repository.dart';
import 'package:livocal/shared/ui/livocal_buttons.dart';
import 'package:livocal/shared/utils/app_localizations.dart';
import 'package:livocal/shared/utils/snackbars.dart';
import 'package:livocal/theme/app_colors.dart';

void showSendPaymentSheet({
  required BuildContext context,
  required User self,
  required User other,
  required String contactName,
  required Function(String amount, String note,
          [String? method,
          String? txId,
          String? paymentRecordId,
          String? messageId,
          String? displayAmount])
      onPaymentConfirmed,
}) {
  final isDark = Theme.of(context).brightness == Brightness.dark;
  showModalBottomSheet(
    context: context,
    isScrollControlled: true,
    backgroundColor: isDark ? AppColors.darkSurface : Colors.white,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
    ),
    builder: (ctx) => _SendPaymentSheetContent(
      self: self,
      other: other,
      contactName: contactName,
      onPaymentConfirmed: onPaymentConfirmed,
    ),
  );
}

class _SendPaymentSheetContent extends ConsumerStatefulWidget {
  const _SendPaymentSheetContent({
    required this.self,
    required this.other,
    required this.contactName,
    required this.onPaymentConfirmed,
  });

  final User self;
  final User other;
  final String contactName;
  final Function(String amount, String note,
      [String? method,
      String? txId,
      String? paymentRecordId,
      String? messageId,
      String? displayAmount]) onPaymentConfirmed;

  @override
  ConsumerState<_SendPaymentSheetContent> createState() =>
      _SendPaymentSheetContentState();
}

class _SendPaymentSheetContentState
    extends ConsumerState<_SendPaymentSheetContent> {
  final TextEditingController _amountController =
      TextEditingController(text: '10');
  final TextEditingController _noteController = TextEditingController();
  final TextEditingController _trxIdController = TextEditingController();

  String _selectedMethod = 'wallet'; // 'wallet', 'mfs', 'crypto'
  String _mfsType = 'bKash'; // 'bKash' or 'Nagad'
  String _cryptoNetwork =
      'Binance Pay'; // 'Binance Pay', 'USDT TRC-20', 'USDT BEP-20'
  bool _isProcessing = false;
  UserWallet? _wallet;
  String? _p2pIdempotencyKey;

  String? _recipientBinancePay;
  String? _recipientTrc20;
  String? _recipientBep20;
  String? _recipientBkash;
  String? _recipientNagad;
  bool _isLoadingRecipientSettings = true;
  P2pRates _rates = P2pRates.fallback;

  final List<String> _quickAmounts = ['5', '10', '25', '50', '100'];

  @override
  void initState() {
    super.initState();
    _amountController.addListener(_onAmountChanged);
    _fetchWallet();
    _fetchRecipientPaymentSettings();
    _fetchRates();
  }

  Future<void> _fetchRates() async {
    final rates = await ref.read(walletRepositoryProvider).getP2pRates();
    if (mounted) setState(() => _rates = rates);
  }

  void _onAmountChanged() {
    _p2pIdempotencyKey = null;
  }

  Future<void> _fetchWallet() async {
    try {
      final w =
          await ref.read(walletRepositoryProvider).getWallet(widget.self.id);
      if (mounted) {
        setState(() {
          _wallet = w;
        });
      }
    } catch (e) {
      debugPrint('[PaymentSheet] _fetchWallet error: $e');
    }
  }

  Future<void> _fetchRecipientPaymentSettings() async {
    final otherId = widget.other.id;
    if (otherId.isEmpty) {
      if (mounted) setState(() => _isLoadingRecipientSettings = false);
      return;
    }

    // 1. Authoritative Backend Endpoint via Admin SDK (bypasses Firestore client rules)
    try {
      final idToken = await GeminiLiveTranslator.getAuthToken();
      final url = Uri.parse(
          '${AppConfig.walletRecipientPaymentSettingsUrl}?recipientId=$otherId');
      final res = await http.get(
        url,
        headers: await AppCheckService.withAppCheck({
          if (idToken != null) 'Authorization': 'Bearer $idToken',
        }),
      ).timeout(const Duration(seconds: 4));

      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        if (mounted) {
          setState(() {
            _recipientBinancePay = data['binancePayId'] as String?;
            _recipientTrc20 = data['cryptoUsdtTrc20'] as String?;
            _recipientBep20 = data['cryptoUsdtBep20'] as String?;
            _recipientBkash = data['bkashNumber'] as String?;
            _recipientNagad = data['nagadNumber'] as String?;
            _isLoadingRecipientSettings = false;
          });
          return;
        }
      }
    } catch (backendErr) {
      debugPrint(
          '[PaymentSheet] Backend recipient-payment-settings error: $backendErr');
    }

    // The direct Firestore fallback was removed: wallet rules intentionally
    // deny reading another user's payment settings. If the backend rejects the
    // request (no reply/payment context yet), the sheet still lets the sender
    // type the receiving number manually.
    if (mounted) setState(() => _isLoadingRecipientSettings = false);
  }

  @override
  void dispose() {
    _amountController.removeListener(_onAmountChanged);
    _amountController.dispose();
    _noteController.dispose();
    _trxIdController.dispose();
    super.dispose();
  }

  double get _usdToBdtRate => _rates.usdToBdt;

  String get _recipientPhone {
    final phone = widget.other.phone.getFormattedNumber();
    if (phone.isNotEmpty) return phone;
    if (widget.other.phoneNumber.isNotEmpty) return widget.other.phoneNumber;
    return '';
  }

  String get _targetMfsNumber {
    if (_mfsType == 'bKash' &&
        _recipientBkash != null &&
        _recipientBkash!.trim().isNotEmpty) {
      return _recipientBkash!.trim();
    }
    if (_mfsType == 'Nagad' &&
        _recipientNagad != null &&
        _recipientNagad!.trim().isNotEmpty) {
      return _recipientNagad!.trim();
    }
    return _recipientPhone;
  }

  double get _calculatedBdtAmount {
    final amt = double.tryParse(_amountController.text.trim()) ?? 0.0;
    return amt * _usdToBdtRate;
  }

  String get _currentCryptoDepositAddress {
    switch (_cryptoNetwork) {
      case 'USDT TRC-20':
        return (_recipientTrc20 ?? '').trim();
      case 'USDT BEP-20':
        return (_recipientBep20 ?? '').trim();
      case 'Binance Pay':
      default:
        return (_recipientBinancePay ?? '').trim();
    }
  }

  bool get _isCurrentCryptoConfigured =>
      _currentCryptoDepositAddress.isNotEmpty;

  int get _calculatedMinutesForAmount {
    final amt = double.tryParse(_amountController.text.trim()) ?? 0;
    return (amt * _rates.minutesPerUsd).round();
  }

  Future<void> _processPayment() async {
    final amountStr = _amountController.text.trim();
    final amount = double.tryParse(amountStr);
    if (amount == null || amount <= 0) {
      showSnackBar(
        context: context,
        content: 'Please enter a valid amount',
        type: SnacBarType.error,
      );
      return;
    }

    setState(() => _isProcessing = true);
    final rawNote = _noteController.text.trim();
    final cleanNote =
        rawNote.length > 100 ? rawNote.substring(0, 100) : rawNote;

    try {
      final clientMessageId = const Uuid().v4();
      String methodDisplay = AppStrings.tr(ref, 'livocalInAppWallet');
      String txId = '';
      String? paymentRecordId;

      if (_selectedMethod == 'wallet') {
        methodDisplay = 'Livocal Wallet';
        final minutesToSend = _calculatedMinutesForAmount;
        final available = _wallet?.balanceMinutes ?? 0;

        if (minutesToSend > available) {
          setState(() => _isProcessing = false);
          showSnackBar(
            context: context,
            content:
                'Insufficient wallet balance ($available mins available). Please recharge.',
            type: SnacBarType.error,
          );
          return;
        }

        // Stable per-attempt idempotency key preserved across network retries and sheet interaction
        _p2pIdempotencyKey ??=
            'p2p_${widget.self.id.substring(0, widget.self.id.length > 8 ? 8 : widget.self.id.length)}_${widget.other.id.substring(0, widget.other.id.length > 8 ? 8 : widget.other.id.length)}_${minutesToSend}_${DateTime.now().millisecondsSinceEpoch}';
        final idempotencyKey = _p2pIdempotencyKey!;
        final transferResult =
            await ref.read(walletRepositoryProvider).transferMinutes(
                  fromUserId: widget.self.id,
                  toUserId: widget.other.id,
                  minutes: minutesToSend,
                  note: cleanNote,
                  idempotencyKey: idempotencyKey,
                  messageId: clientMessageId,
                );

        if (!transferResult.success) {
          setState(() => _isProcessing = false);
          if (mounted) {
            showSnackBar(
              context: context,
              content: transferResult.message ??
                  'Wallet transfer failed. Please try again.',
              type: SnacBarType.error,
            );
          }
          return;
        }
        _p2pIdempotencyKey = null; // Succeeded: clear sticky key
        txId = transferResult.transferId ?? 'p2p_idem_$idempotencyKey';
        paymentRecordId = txId;
      } else if (_selectedMethod == 'mfs') {
        methodDisplay = '$_mfsType MFS';
        final targetMfsNumber = _targetMfsNumber.trim();
        if (targetMfsNumber.isEmpty) {
          setState(() => _isProcessing = false);
          showSnackBar(
            context: context,
            content:
                '${widget.contactName} has not configured a verified $_mfsType number. Please send minutes via Livocal Wallet.',
            type: SnacBarType.error,
          );
          return;
        }
        final trx = _trxIdController.text.trim();
        final trxRegex = RegExp(r'^[A-Za-z0-9]{8,10}$');
        if (!trxRegex.hasMatch(trx)) {
          setState(() => _isProcessing = false);
          showSnackBar(
            context: context,
            content:
                'Please enter a valid 8-10 character alphanumeric $_mfsType TrxID (e.g. BL9A7K2M9X)',
            type: SnacBarType.error,
          );
          return;
        }
        txId = trx.toUpperCase();
      } else {
        if (!_isCurrentCryptoConfigured) {
          setState(() => _isProcessing = false);
          showSnackBar(
            context: context,
            content:
                '${widget.contactName} has not configured a verified $_cryptoNetwork address. Please send minutes via Livocal Wallet.',
            type: SnacBarType.error,
          );
          return;
        }
        methodDisplay = 'Crypto ($_cryptoNetwork)';
        final hash = _trxIdController.text.trim();
        final hashRegex = RegExp(r'^[A-Za-z0-9]{8,80}$');
        if (!hashRegex.hasMatch(hash)) {
          setState(() => _isProcessing = false);
          showSnackBar(
            context: context,
            content:
                'Please enter a valid Transaction Hash / Binance Order ID (min 8 chars)',
            type: SnacBarType.error,
          );
          return;
        }
        txId = hash.toUpperCase();
      }

      // Log central audit record in p2p_payments for manual MFS and Crypto transfers
      if (_selectedMethod != 'wallet') {
        final payRecordId = 'p2p_${const Uuid().v4()}';
        paymentRecordId = payRecordId;
        try {
          await FirebaseFirestore.instance
              .collection('p2p_payments')
              .doc(payRecordId)
              .set({
            'id': payRecordId,
            'messageId': clientMessageId,
            'boundMessageId': clientMessageId,
            'type': _selectedMethod,
            'currency': _selectedMethod == 'mfs' ? 'BDT' : 'USDT',
            'bdtAmount': _selectedMethod == 'mfs'
                ? _calculatedBdtAmount.toStringAsFixed(0)
                : null,
            'cryptoNetwork':
                _selectedMethod == 'crypto' ? _cryptoNetwork : null,
            'recipientAddress': _selectedMethod == 'crypto'
                ? _currentCryptoDepositAddress
                : _targetMfsNumber.trim(),
            'methodDisplay': methodDisplay,
            'amount': amountStr,
            'senderId': widget.self.id,
            'senderPhone': widget.self.phone.getFormattedNumber(),
            'recipientId': widget.other.id,
            'recipientPhone': widget.other.phone.getFormattedNumber(),
            'recipientName': widget.contactName,
            'txId': txId,
            'note': cleanNote,
            'status': 'pending', // Strictly pending to prevent audit forgery
            'createdAt': FieldValue.serverTimestamp(),
          });
        } catch (err) {
          debugPrint('[PaymentSheet] Error logging to p2p_payments: $err');
          if (mounted) {
            setState(() => _isProcessing = false);
            showSnackBar(
              context: context,
              content:
                  'Failed to record payment verification. Please check connection and try again.',
              type: SnacBarType.error,
            );
          }
          return;
        }
      }

      if (!mounted) return;
      setState(() => _isProcessing = false);
      Navigator.pop(context);

      widget.onPaymentConfirmed(
        amountStr,
        cleanNote,
        methodDisplay,
        txId,
        paymentRecordId,
        clientMessageId,
        _selectedMethod == 'mfs'
            ? _calculatedBdtAmount.toStringAsFixed(0)
            : null,
      );

      showSnackBar(
        context: context,
        content: '\$$amountStr payment sent to ${widget.contactName}!',
        type: SnacBarType.info,
      );
    } catch (e) {
      if (mounted) {
        setState(() => _isProcessing = false);
        showSnackBar(
          context: context,
          content: 'Payment failed: $e',
          type: SnacBarType.error,
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final availableMinutes = _wallet?.balanceMinutes ?? 0;
    final neededMinutes = _calculatedMinutesForAmount;
    final hasEnoughWallet = availableMinutes >= neededMinutes;

    return Padding(
      padding: EdgeInsets.only(
        left: 20,
        right: 20,
        top: 20,
        bottom: MediaQuery.of(context).viewInsets.bottom + 24,
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: Colors.grey.withValues(alpha: 0.4),
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            ),
            const SizedBox(height: 16),
            Row(
              children: [
                Container(
                  width: 40,
                  height: 40,
                  decoration: const BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: AppColors.brandGradient,
                  ),
                  child: const Icon(
                    Icons.payments_rounded,
                    color: Colors.white,
                    size: 22,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        AppStrings.tr(
                          ref,
                          'sendPaymentTo',
                          args: {'name': widget.contactName},
                        ),
                        style: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.bold,
                        ),
                        overflow: TextOverflow.ellipsis,
                      ),
                      Text(
                        _recipientPhone,
                        style: const TextStyle(
                          fontSize: 13,
                          color: Colors.grey,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const Divider(height: 24),

            // Amount input
            Center(
              child: IntrinsicWidth(
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    const Text(
                      '\$',
                      style: TextStyle(
                        fontSize: 34,
                        fontWeight: FontWeight.bold,
                        color: AppColors.primary,
                      ),
                    ),
                    const SizedBox(width: 4),
                    SizedBox(
                      width: 130,
                      child: TextField(
                        controller: _amountController,
                        keyboardType: const TextInputType.numberWithOptions(
                          decimal: true,
                        ),
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          fontSize: 34,
                          fontWeight: FontWeight.bold,
                        ),
                        decoration: const InputDecoration(
                          border: InputBorder.none,
                          hintText: '0',
                        ),
                        onChanged: (_) => setState(() {}),
                      ),
                    ),
                    const Text(
                      'USD',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.bold,
                        color: Colors.grey,
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 8),

            // Quick amount chips
            Center(
              child: Wrap(
                spacing: 8,
                children: _quickAmounts.map((amt) {
                  final isSelected = _amountController.text == amt;
                  return ChoiceChip(
                    label: Text('\$$amt'),
                    selected: isSelected,
                    selectedColor: AppColors.primary.withValues(alpha: 0.2),
                    labelStyle: TextStyle(
                      color: isSelected
                          ? AppColors.primary
                          : (isDark ? Colors.white : Colors.black87),
                      fontWeight: FontWeight.w600,
                    ),
                    onSelected: (val) {
                      setState(() {
                        _amountController.text = amt;
                      });
                    },
                  );
                }).toList(),
              ),
            ),
            const SizedBox(height: 16),

            // Note field
            TextField(
              controller: _noteController,
              maxLength: 100,
              inputFormatters: [LengthLimitingTextInputFormatter(100)],
              decoration: InputDecoration(
                hintText: 'Add a note (e.g. Freelance, Dinner, Translation)',
                hintStyle: const TextStyle(fontSize: 13.5),
                prefixIcon: const Icon(Icons.note_alt_outlined, size: 20),
                contentPadding:
                    const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                border:
                    OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
              ),
            ),
            const SizedBox(height: 16),

            // Payment method selector
            Text(
              AppStrings.tr(ref, 'selectPaymentMethod'),
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w700,
                color: Colors.grey,
              ),
            ),
            const SizedBox(height: 8),
            Container(
              decoration: BoxDecoration(
                border: Border.all(color: Colors.grey.withValues(alpha: 0.3)),
                borderRadius: BorderRadius.circular(12),
              ),
              child: RadioGroup<String>(
                groupValue: _selectedMethod,
                onChanged: (val) {
                  if (val != null) setState(() => _selectedMethod = val);
                },
                child: Column(
                  children: [
                    RadioListTile<String>(
                      value: 'wallet',
                      title: Row(
                        children: [
                          const Icon(
                            Icons.account_balance_wallet,
                            size: 20,
                            color: AppColors.primary,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  AppStrings.tr(ref, 'livocalInAppWallet'),
                                  style: const TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                Text(
                                  AppStrings.tr(
                                    ref,
                                    'walletBalanceTransfer',
                                    args: {
                                      'available': '$availableMinutes',
                                      'needed': '$neededMinutes',
                                    },
                                  ),
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: hasEnoughWallet
                                        ? const Color(0xFF00D4C8)
                                        : Colors.redAccent,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    const Divider(height: 1),
                    RadioListTile<String>(
                      value: 'mfs',
                      title: Row(
                        children: [
                          const Icon(
                            Icons.phone_android,
                            size: 20,
                            color: Colors.pinkAccent,
                          ),
                          const SizedBox(width: 8),
                          Text(
                            AppStrings.tr(ref, 'bkashNagadMfs'),
                            style: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const Divider(height: 1),
                    RadioListTile<String>(
                      value: 'crypto',
                      title: Row(
                        children: [
                          const Icon(
                            Icons.currency_bitcoin,
                            size: 20,
                            color: Colors.orange,
                          ),
                          const SizedBox(width: 8),
                          Text(
                            AppStrings.tr(ref, 'cryptoBinanceUsdt'),
                            style: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),

            // Method-Specific Interactive Configuration Cards
            if (_selectedMethod == 'wallet' && !hasEnoughWallet) ...[
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.redAccent.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(
                    color: Colors.redAccent.withValues(alpha: 0.3),
                  ),
                ),
                child: Row(
                  children: [
                    const Icon(
                      Icons.warning_amber_rounded,
                      color: Colors.redAccent,
                      size: 22,
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        AppStrings.tr(
                          ref,
                          'shortByMinutes',
                          args: {
                            'minutes': '${neededMinutes - availableMinutes}'
                          },
                        ),
                        style: const TextStyle(fontSize: 12.5),
                      ),
                    ),
                    TextButton(
                      style: TextButton.styleFrom(
                        backgroundColor: AppColors.primary,
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 6,
                        ),
                      ),
                      onPressed: () {
                        showMinuteRechargeSheet(
                          context,
                          user: widget.self,
                          onRecharged: _fetchWallet,
                        );
                      },
                      child: Text(AppStrings.tr(ref, 'rechargeNowBtn')),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
            ] else if (_selectedMethod == 'mfs') ...[
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: isDark
                      ? const Color(0xFF222E35)
                      : AppColors.lightSurfaceContainer,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        ChoiceChip(
                          label: const Text('bKash'),
                          selected: _mfsType == 'bKash',
                          selectedColor:
                              Colors.pinkAccent.withValues(alpha: 0.25),
                          onSelected: (_) => setState(() => _mfsType = 'bKash'),
                        ),
                        const SizedBox(width: 8),
                        ChoiceChip(
                          label: const Text('Nagad'),
                          selected: _mfsType == 'Nagad',
                          selectedColor: Colors.orange.withValues(alpha: 0.25),
                          onSelected: (_) => setState(() => _mfsType = 'Nagad'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    // Live USD to BDT Conversion Rate Display
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 10, vertical: 7),
                      decoration: BoxDecoration(
                        color: (_mfsType == 'bKash'
                                ? Colors.pinkAccent
                                : Colors.orange)
                            .withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(
                          color: (_mfsType == 'bKash'
                                  ? Colors.pinkAccent
                                  : Colors.orange)
                              .withValues(alpha: 0.3),
                        ),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            Icons.currency_exchange_rounded,
                            size: 16,
                            color: _mfsType == 'bKash'
                                ? Colors.pinkAccent
                                : Colors.orange,
                          ),
                          const SizedBox(width: 6),
                          Expanded(
                            child: Text(
                              AppStrings.tr(
                                ref,
                                'liveRateSummary',
                                args: {
                                  'rate': '${_usdToBdtRate.toInt()}',
                                  'total':
                                      _calculatedBdtAmount.toStringAsFixed(0),
                                },
                              ),
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                color: _mfsType == 'bKash'
                                    ? Colors.pinkAccent
                                    : Colors.orange,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                '${widget.contactName}\'s $_mfsType Number:',
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: Colors.grey,
                                ),
                              ),
                              Text(
                                _targetMfsNumber.trim().isEmpty
                                    ? 'No verified $_mfsType number available'
                                    : _targetMfsNumber.trim(),
                                style: const TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          icon: const Icon(
                            Icons.copy_rounded,
                            size: 19,
                            color: AppColors.primary,
                          ),
                          onPressed: _targetMfsNumber.trim().isEmpty
                              ? null
                              : () {
                                  final number = _targetMfsNumber.trim();
                                  Clipboard.setData(
                                    ClipboardData(text: number),
                                  );
                                  showSnackBar(
                                    context: context,
                                    content: '$number copied to clipboard!',
                                    type: SnacBarType.info,
                                  );
                                },
                          tooltip: 'Copy Number',
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    TextField(
                      controller: _trxIdController,
                      decoration: InputDecoration(
                        hintText:
                            'Enter 8-10 digit alphanumeric $_mfsType TrxID',
                        hintStyle: const TextStyle(fontSize: 13),
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 10,
                        ),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(8),
                        ),
                        suffixIcon: TextButton(
                          onPressed: () async {
                            final data =
                                await Clipboard.getData(Clipboard.kTextPlain);
                            if (data?.text != null) {
                              setState(() {
                                _trxIdController.text = data!.text!.trim();
                              });
                            }
                          },
                          child: Text(AppStrings.tr(ref, 'paste')),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
            ] else if (_selectedMethod == 'crypto') ...[
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: isDark
                      ? const Color(0xFF222E35)
                      : AppColors.lightSurfaceContainer,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      spacing: 6,
                      children: [
                        'Binance Pay',
                        'USDT TRC-20',
                        'USDT BEP-20',
                      ].map((net) {
                        return ChoiceChip(
                          label:
                              Text(net, style: const TextStyle(fontSize: 12)),
                          selected: _cryptoNetwork == net,
                          selectedColor: Colors.orange.withValues(alpha: 0.25),
                          onSelected: (_) =>
                              setState(() => _cryptoNetwork = net),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 10),
                    if (_isLoadingRecipientSettings) ...[
                      const Center(
                        child: Padding(
                          padding: EdgeInsets.all(12),
                          child: CircularProgressIndicator(strokeWidth: 2),
                        ),
                      ),
                    ] else if (!_isCurrentCryptoConfigured) ...[
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: Colors.amber.withValues(alpha: 0.12),
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(
                            color: Colors.amber.shade700.withValues(alpha: 0.5),
                          ),
                        ),
                        child: Row(
                          children: [
                            Icon(
                              Icons.warning_amber_rounded,
                              color: Colors.amber.shade800,
                              size: 20,
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                '${widget.contactName} has not added their verified $_cryptoNetwork address yet. To prevent loss of cryptocurrency, direct crypto transfer to this user is unavailable. Please transfer minutes via Livocal Wallet.',
                                style: TextStyle(
                                  color: isDark
                                      ? Colors.amber.shade200
                                      : Colors.amber.shade900,
                                  fontSize: 12,
                                  height: 1.3,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ] else ...[
                      // Recipient's Verified Crypto Deposit Address with 1-Tap Copy
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 12, vertical: 9),
                        decoration: BoxDecoration(
                          color:
                              isDark ? const Color(0xFF1E282D) : Colors.white,
                          borderRadius: BorderRadius.circular(8),
                          border: Border.all(
                              color: Colors.orange.withValues(alpha: 0.35)),
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    '${widget.contactName}\'s ${_cryptoNetwork == "Binance Pay" ? "Binance Pay ID" : "$_cryptoNetwork Deposit Address"}:',
                                    style: const TextStyle(
                                      fontSize: 11,
                                      color: Colors.grey,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                  const SizedBox(height: 3),
                                  SelectableText(
                                    _currentCryptoDepositAddress,
                                    style: const TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.bold,
                                      letterSpacing: 0.4,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            IconButton(
                              icon: const Icon(
                                Icons.copy_rounded,
                                size: 19,
                                color: Colors.orange,
                              ),
                              tooltip: 'Copy Address',
                              onPressed: () {
                                Clipboard.setData(
                                  ClipboardData(
                                      text: _currentCryptoDepositAddress),
                                );
                                showSnackBar(
                                  context: context,
                                  content:
                                      '$_cryptoNetwork address copied to clipboard!',
                                  type: SnacBarType.info,
                                );
                              },
                            ),
                          ],
                        ),
                      ),
                    ],
                    const SizedBox(height: 10),
                    TextField(
                      controller: _trxIdController,
                      decoration: InputDecoration(
                        hintText: 'Enter TxHash / Binance Order ID',
                        hintStyle: const TextStyle(fontSize: 13),
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 10,
                        ),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(8),
                        ),
                        suffixIcon: TextButton(
                          onPressed: () async {
                            final data =
                                await Clipboard.getData(Clipboard.kTextPlain);
                            if (data?.text != null) {
                              setState(() {
                                _trxIdController.text = data!.text!.trim();
                              });
                            }
                          },
                          child: Text(AppStrings.tr(ref, 'paste')),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
            ],

            // Submit Button
            PrimaryButton(
              label: AppStrings.tr(
                ref,
                'confirmPayment',
                args: {
                  'amount':
                      '\$${_amountController.text.trim().isEmpty ? "0" : _amountController.text.trim()}',
                },
              ),
              loading: _isProcessing,
              onPressed: (_isProcessing ||
                      (_selectedMethod == 'crypto' &&
                          !_isCurrentCryptoConfigured))
                  ? null
                  : _processPayment,
            ),
          ],
        ),
      ),
    );
  }
}
