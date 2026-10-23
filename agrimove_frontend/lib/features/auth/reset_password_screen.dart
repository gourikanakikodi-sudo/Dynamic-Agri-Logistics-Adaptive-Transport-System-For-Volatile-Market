import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../../core/auth_service.dart';
import '../../core/constants.dart';
import '../../core/theme.dart';

/// Reset Password screen — POST /api/v1/auth/reset-password
///
/// Receives [email] from [ForgotPasswordScreen] (already submitted).
/// User enters the 6-digit OTP from their email, a new password, and confirms it.
///
/// Backend validation rules (zod schemas — mirrored here):
///   OTP:         exactly 6 digits
///   newPassword: min 8, max 72, ≥1 uppercase, ≥1 lowercase, ≥1 digit
///   confirmPassword: must equal newPassword
///
/// On success: all sessions terminated server-side — user is routed to login.
/// No token is issued by this endpoint.
///
/// Error handling:
///   - Invalid OTP          → inline error from backend
///   - Expired OTP          → inline error + hint to go back and request again
///   - Passwords don't match → client-side validation (also server-validated)
///   - Network failure      → inline error
class ResetPasswordScreen extends StatefulWidget {
  final String email;
  const ResetPasswordScreen({super.key, required this.email});

  @override
  State<ResetPasswordScreen> createState() => _ResetPasswordScreenState();
}

class _ResetPasswordScreenState extends State<ResetPasswordScreen> {
  final _formKey = GlobalKey<FormState>();
  final _otpCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  final _confirmCtrl = TextEditingController();

  bool _obscureNew = true;
  bool _obscureConfirm = true;
  bool _submitting = false;
  String? _errorMsg;

  @override
  void dispose() {
    _otpCtrl.dispose();
    _passwordCtrl.dispose();
    _confirmCtrl.dispose();
    super.dispose();
  }

  // ── Validate password against backend zPassword rules ────────────────────

  String? _validatePassword(String? v) {
    final pw = v ?? '';
    if (pw.isEmpty) return 'Password is required';
    if (pw.length < 8) return 'Password must be at least 8 characters';
    if (pw.length > 72) return 'Password must not exceed 72 characters';
    if (!RegExp(r'(?=.*[a-z])').hasMatch(pw)) {
      return 'Password must contain at least one lowercase letter';
    }
    if (!RegExp(r'(?=.*[A-Z])').hasMatch(pw)) {
      return 'Password must contain at least one uppercase letter';
    }
    if (!RegExp(r'(?=.*\d)').hasMatch(pw)) {
      return 'Password must contain at least one number';
    }
    return null;
  }

  // ── Submit ────────────────────────────────────────────────────────────────

  Future<void> _onSubmit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _submitting = true;
      _errorMsg = null;
    });

    final error = await AuthService.resetPassword(
      email: widget.email,
      otp: _otpCtrl.text.trim(),
      newPassword: _passwordCtrl.text,
      confirmPassword: _confirmCtrl.text,
    );

    if (!mounted) return;
    setState(() => _submitting = false);

    if (error == null) {
      // Success — show snackbar then replace entire stack with login screen.
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: const Text(
            'Password reset successful. Please sign in with your new password.',
          ),
          backgroundColor: AppTheme.primary,
          behavior: SnackBarBehavior.floating,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
          duration: const Duration(seconds: 3),
        ),
      );
      // Remove all routes back to login — user must re-authenticate.
      Navigator.pushNamedAndRemoveUntil(
        context,
        AppRoutes.login,
        (_) => false,
      );
    } else {
      setState(() => _errorMsg = error);
    }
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
          'Reset Password',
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
                  _buildExpiredHint(),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  // ── Header ────────────────────────────────────────────────────────────────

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
          child: const Icon(Icons.password_outlined,
              size: 36, color: AppTheme.primary),
        ),
        const SizedBox(height: 16),
        const Text(
          'Create new password',
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: 22,
            fontWeight: FontWeight.bold,
            color: AppTheme.textPrimary,
          ),
        ),
        const SizedBox(height: 8),
        const Text(
          'Enter the 6-digit code sent to:',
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

  // ── Form card ─────────────────────────────────────────────────────────────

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
            // ── OTP ──────────────────────────────────────────────────────
            TextFormField(
              controller: _otpCtrl,
              keyboardType: TextInputType.number,
              textAlign: TextAlign.center,
              maxLength: 6,
              autofocus: true,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              style: const TextStyle(
                fontSize: 28,
                fontWeight: FontWeight.bold,
                letterSpacing: 12,
                color: AppTheme.primaryDark,
              ),
              decoration: InputDecoration(
                labelText: 'Reset Code',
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
                if (otp.isEmpty) return 'Please enter the reset code';
                if (otp.length != 6) return 'Code must be exactly 6 digits';
                if (!RegExp(r'^\d{6}$').hasMatch(otp)) {
                  return 'Code must contain digits only';
                }
                return null;
              },
            ),
            const SizedBox(height: 20),

            // ── New password ─────────────────────────────────────────────
            TextFormField(
              controller: _passwordCtrl,
              obscureText: _obscureNew,
              textInputAction: TextInputAction.next,
              decoration: InputDecoration(
                labelText: 'New password',
                prefixIcon: const Icon(Icons.lock_outlined),
                suffixIcon: IconButton(
                  icon: Icon(_obscureNew
                      ? Icons.visibility_off_outlined
                      : Icons.visibility_outlined),
                  onPressed: () => setState(() => _obscureNew = !_obscureNew),
                ),
                helperText: 'Min 8 chars · uppercase · lowercase · number',
                helperMaxLines: 2,
              ),
              validator: _validatePassword,
            ),
            const SizedBox(height: 16),

            // ── Confirm password ─────────────────────────────────────────
            TextFormField(
              controller: _confirmCtrl,
              obscureText: _obscureConfirm,
              textInputAction: TextInputAction.done,
              onFieldSubmitted: (_) => _onSubmit(),
              decoration: InputDecoration(
                labelText: 'Confirm new password',
                prefixIcon: const Icon(Icons.lock_outlined),
                suffixIcon: IconButton(
                  icon: Icon(_obscureConfirm
                      ? Icons.visibility_off_outlined
                      : Icons.visibility_outlined),
                  onPressed: () =>
                      setState(() => _obscureConfirm = !_obscureConfirm),
                ),
              ),
              validator: (v) {
                if (v == null || v.isEmpty) {
                  return 'Please confirm your new password';
                }
                if (v != _passwordCtrl.text) {
                  return 'Passwords do not match';
                }
                return null;
              },
            ),

            // ── Inline backend error ─────────────────────────────────────
            if (_errorMsg != null) ...[
              const SizedBox(height: 12),
              _errorBox(_errorMsg!),
            ],

            const SizedBox(height: 24),

            // ── Submit ───────────────────────────────────────────────────
            ElevatedButton(
              onPressed: _submitting ? null : _onSubmit,
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.primary,
                foregroundColor: Colors.white,
                minimumSize: const Size.fromHeight(50),
                shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(10)),
                textStyle:
                    const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
              ),
              child: _submitting
                  ? const SizedBox(
                      height: 22,
                      width: 22,
                      child: CircularProgressIndicator(
                          color: Colors.white, strokeWidth: 2),
                    )
                  : const Text('Reset Password'),
            ),
          ],
        ),
      ),
    );
  }

  // ── Expired OTP hint ──────────────────────────────────────────────────────

  Widget _buildExpiredHint() {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        const Text(
          "Code expired or not received?",
          style: TextStyle(fontSize: 13, color: AppTheme.textSecondary),
        ),
        TextButton(
          onPressed: () {
            // Pop back to ForgotPasswordScreen so the user can request a new code.
            Navigator.pop(context);
          },
          style: TextButton.styleFrom(
            padding: EdgeInsets.zero,
            minimumSize: Size.zero,
            tapTargetSize: MaterialTapTargetSize.shrinkWrap,
          ),
          child: const Text(
            ' Request again',
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: AppTheme.primary,
            ),
          ),
        ),
      ],
    );
  }

  // ── Error box helper ──────────────────────────────────────────────────────

  Widget _errorBox(String message) => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: AppTheme.error.withValues(alpha: 0.08),
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: AppTheme.error.withValues(alpha: 0.3)),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(Icons.error_outline, color: AppTheme.error, size: 16),
            const SizedBox(width: 8),
            Expanded(
              child: Text(message,
                  style: const TextStyle(color: AppTheme.error, fontSize: 13)),
            ),
          ],
        ),
      );
}
