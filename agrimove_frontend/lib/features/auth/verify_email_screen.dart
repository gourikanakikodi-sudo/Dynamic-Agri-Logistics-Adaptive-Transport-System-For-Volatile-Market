import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../core/auth_service.dart';
import '../../core/theme.dart';

/// Verify Email screen — POST /api/v1/auth/verify-email
///
/// Accepts the 6-digit OTP sent to [email] after registration.
/// On success: stores token + user data, navigates to role dashboard.
/// On failure: displays the backend error message inline.
/// Resend: POST /api/v1/auth/resend-otp with a cooldown to prevent spam.
class VerifyEmailScreen extends StatefulWidget {
  final String email;

  const VerifyEmailScreen({super.key, required this.email});

  @override
  State<VerifyEmailScreen> createState() => _VerifyEmailScreenState();
}

class _VerifyEmailScreenState extends State<VerifyEmailScreen> {
  final _formKey = GlobalKey<FormState>();
  final _otpCtrl = TextEditingController();
  final _otpFocus = FocusNode();

  bool _verifying = false;
  bool _resending = false;
  String? _errorMsg;

  // Cooldown: prevent resend spam — 60 s countdown
  int _resendCooldown = 0;
  bool get _canResend => !_resending && _resendCooldown == 0;

  @override
  void dispose() {
    _otpCtrl.dispose();
    _otpFocus.dispose();
    super.dispose();
  }

  // ── Verify ──────────────────────────────────────────────────────────────

  Future<void> _onVerify() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _verifying = true;
      _errorMsg = null;
    });

    final result = await AuthService.verifyEmail(
      email: widget.email,
      otp: _otpCtrl.text.trim(),
    );

    if (!mounted) return;
    setState(() => _verifying = false);

    if (result.success && result.route != null) {
      // Remove all previous routes so back-button cannot return here.
      Navigator.pushNamedAndRemoveUntil(
        context,
        result.route!,
        (_) => false,
      );
    } else {
      setState(() => _errorMsg = result.errorMessage ?? 'Verification failed.');
    }
  }

  // ── Resend ───────────────────────────────────────────────────────────────

  Future<void> _onResend() async {
    if (!_canResend) return;
    setState(() {
      _resending = true;
      _errorMsg = null;
    });

    final error = await AuthService.resendOtp(widget.email);

    if (!mounted) return;
    setState(() => _resending = false);

    if (error == null) {
      _startCooldown();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: const Text(
              'A new verification code has been sent to your email.'),
          backgroundColor: AppTheme.primary,
          behavior: SnackBarBehavior.floating,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
          duration: const Duration(seconds: 3),
        ),
      );
    } else {
      setState(() => _errorMsg = error);
    }
  }

  void _startCooldown() {
    setState(() => _resendCooldown = 60);
    Future.doWhile(() async {
      await Future.delayed(const Duration(seconds: 1));
      if (!mounted) return false;
      setState(() => _resendCooldown--);
      return _resendCooldown > 0;
    });
  }

  // ── Build ────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      appBar: AppBar(
        backgroundColor: AppTheme.surface,
        elevation: 0,
        automaticallyImplyLeading: true,
        title: const Text(
          'Verify Email',
          style: TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.w600,
            color: AppTheme.textPrimary,
          ),
        ),
        centerTitle: true,
        bottom: const PreferredSize(
          preferredSize: Size.fromHeight(1),
          child: Divider(height: 1, color: AppTheme.border),
        ),
      ),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 480),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _buildHeader(),
                  const SizedBox(height: 28),
                  _buildFormCard(),
                  const SizedBox(height: 20),
                  _buildResendRow(),
                  const SizedBox(height: 16),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  // ── Header ───────────────────────────────────────────────────────────────

  Widget _buildHeader() {
    return Column(
      children: [
        Container(
          width: 72,
          height: 72,
          decoration: BoxDecoration(
            color: AppTheme.primaryLight,
            shape: BoxShape.circle,
            border: Border.all(
                color: AppTheme.primary.withValues(alpha: 0.25), width: 2),
          ),
          child: const Icon(Icons.mark_email_read_outlined,
              size: 36, color: AppTheme.primary),
        ),
        const SizedBox(height: 16),
        const Text(
          'Verify your email',
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: 22,
            fontWeight: FontWeight.bold,
            color: AppTheme.textPrimary,
          ),
        ),
        const SizedBox(height: 8),
        const Text(
          'We sent a 6-digit verification code to:',
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: 13, color: AppTheme.textSecondary),
        ),
        const SizedBox(height: 4),
        Text(
          widget.email,
          textAlign: TextAlign.center,
          style: const TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w600,
            color: AppTheme.primaryDark,
          ),
        ),
      ],
    );
  }

  // ── Form card ────────────────────────────────────────────────────────────

  Widget _buildFormCard() {
    return Container(
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.06),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Form(
        key: _formKey,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // OTP field
            TextFormField(
              controller: _otpCtrl,
              focusNode: _otpFocus,
              keyboardType: TextInputType.number,
              textAlign: TextAlign.center,
              maxLength: 6,
              autofocus: true,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              onFieldSubmitted: (_) => _onVerify(),
              style: const TextStyle(
                fontSize: 28,
                fontWeight: FontWeight.bold,
                letterSpacing: 12,
                color: AppTheme.primaryDark,
              ),
              decoration: InputDecoration(
                labelText: 'Verification Code',
                hintText: '● ● ● ● ● ●',
                hintStyle: const TextStyle(
                    letterSpacing: 8, color: AppTheme.textHint, fontSize: 20),
                prefixIcon: const Icon(Icons.lock_outline),
                counterText: '',
                filled: true,
                fillColor: AppTheme.primaryLight,
                enabledBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide:
                      const BorderSide(color: AppTheme.primary, width: 1.5),
                ),
                focusedBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide:
                      const BorderSide(color: AppTheme.primary, width: 2),
                ),
                errorBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide: const BorderSide(color: AppTheme.error),
                ),
                focusedErrorBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide: const BorderSide(color: AppTheme.error, width: 2),
                ),
              ),
              validator: (v) {
                final otp = v?.trim() ?? '';
                if (otp.isEmpty) return 'Please enter the verification code';
                if (otp.length != 6) return 'Code must be exactly 6 digits';
                if (!RegExp(r'^\d{6}$').hasMatch(otp)) {
                  return 'Code must contain digits only';
                }
                return null;
              },
            ),

            // Inline backend error
            if (_errorMsg != null) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppTheme.error.withValues(alpha: 0.08),
                  borderRadius: BorderRadius.circular(8),
                  border:
                      Border.all(color: AppTheme.error.withValues(alpha: 0.3)),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Icon(Icons.error_outline,
                        color: AppTheme.error, size: 16),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        _errorMsg!,
                        style: const TextStyle(
                            color: AppTheme.error, fontSize: 13),
                      ),
                    ),
                  ],
                ),
              ),
            ],

            const SizedBox(height: 24),

            // Verify button
            ElevatedButton(
              onPressed: _verifying ? null : _onVerify,
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.primary,
                foregroundColor: Colors.white,
                minimumSize: const Size.fromHeight(50),
                shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(10)),
                textStyle:
                    const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
              ),
              child: _verifying
                  ? const SizedBox(
                      height: 22,
                      width: 22,
                      child: CircularProgressIndicator(
                          color: Colors.white, strokeWidth: 2),
                    )
                  : const Text('Verify Email'),
            ),
          ],
        ),
      ),
    );
  }

  // ── Resend row ───────────────────────────────────────────────────────────

  Widget _buildResendRow() {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        const Text(
          "Didn't receive a code?",
          style: TextStyle(fontSize: 13, color: AppTheme.textSecondary),
        ),
        const SizedBox(width: 4),
        _resending
            ? const SizedBox(
                height: 16,
                width: 16,
                child: CircularProgressIndicator(
                    color: AppTheme.primary, strokeWidth: 2),
              )
            : TextButton(
                onPressed: _canResend ? _onResend : null,
                style: TextButton.styleFrom(
                  padding: EdgeInsets.zero,
                  minimumSize: Size.zero,
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  foregroundColor: AppTheme.primary,
                ),
                child: Text(
                  _resendCooldown > 0
                      ? 'Resend in ${_resendCooldown}s'
                      : 'Resend OTP',
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color:
                        _canResend ? AppTheme.primary : AppTheme.textSecondary,
                  ),
                ),
              ),
      ],
    );
  }
}
