import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../services/auth_service.dart';
import '../services/api_service.dart';
import '../theme/app_theme.dart';
import '../widgets/widgets.dart';
import 'register_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _phoneController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _obscurePassword = true;
  String? _activeDemoRole;
  bool _submitting = false;

  final List<_DemoAccount> _demoAccounts = const [
    _DemoAccount(
      roleName: 'FARMER',
      label: 'Farmer',
      phone: '+919000000002',
      icon: Icons.agriculture_rounded,
      subtitle: 'Ramesh Patil',
    ),
    _DemoAccount(
      roleName: 'AGENT',
      label: 'Agent',
      phone: '+919000000003',
      icon: Icons.business_center_rounded,
      subtitle: 'Priya Sharma',
    ),
    _DemoAccount(
      roleName: 'DRIVER',
      label: 'Driver',
      phone: '+919000000004',
      icon: Icons.local_shipping_rounded,
      subtitle: 'Suresh Kumar',
    ),
    _DemoAccount(
      roleName: 'ADMIN',
      label: 'Admin',
      phone: '+919000000001',
      icon: Icons.admin_panel_settings_rounded,
      subtitle: 'System Admin',
    ),
  ];

  @override
  void dispose() {
    _phoneController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _selectDemoAccount(_DemoAccount demo) async {
    final hasManualCredentials = _activeDemoRole == null &&
        (_phoneController.text.trim().isNotEmpty ||
            _passwordController.text.isNotEmpty);
    if (hasManualCredentials) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text(
              'Clear your entered credentials before choosing a demo account.'),
        ),
      );
      return;
    }
    setState(() {
      _activeDemoRole = demo.roleName;
      _phoneController.text = demo.phone;
      _passwordController.text = 'Password123!';
    });
  }

  Future<void> _handleLogin() async {
    if (_submitting || !_formKey.currentState!.validate()) return;
    setState(() => _submitting = true);
    try {
      FocusScope.of(context).unfocus();
      final auth = Provider.of<AuthService>(context, listen: false);
      final success = await auth.login(
        _phoneController.text.trim(),
        _passwordController.text,
      );

      if (!success && mounted && auth.errorMessage != null) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Row(
              children: [
                const Icon(Icons.error_outline_rounded,
                    color: Colors.white, size: 20),
                const SizedBox(width: 10),
                Expanded(child: Text(auth.errorMessage!)),
              ],
            ),
            backgroundColor: AppColors.errorRed,
            behavior: SnackBarBehavior.floating,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
            ),
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _showPasswordRecovery() async {
    final emailController = TextEditingController();
    final otpController = TextEditingController();
    final passwordController = TextEditingController();
    final confirmController = TextEditingController();
    var codeRequested = false;
    var submitting = false;
    String? error;
    String? notice;

    try {
      await showDialog<void>(
        context: context,
        builder: (dialogContext) => StatefulBuilder(
          builder: (dialogContext, setDialogState) => AlertDialog(
            title: const Text('Reset password'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  TextField(
                    controller: emailController,
                    keyboardType: TextInputType.emailAddress,
                    decoration:
                        const InputDecoration(labelText: 'Email address'),
                  ),
                  if (codeRequested) ...[
                    const SizedBox(height: 12),
                    TextField(
                      controller: otpController,
                      keyboardType: TextInputType.number,
                      decoration:
                          const InputDecoration(labelText: 'Reset code'),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: passwordController,
                      obscureText: true,
                      decoration:
                          const InputDecoration(labelText: 'New password'),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: confirmController,
                      obscureText: true,
                      decoration:
                          const InputDecoration(labelText: 'Confirm password'),
                    ),
                  ],
                  if (notice != null) ...[
                    const SizedBox(height: 12),
                    Text(notice!,
                        style: const TextStyle(color: AppColors.textMuted)),
                  ],
                  if (error != null) ...[
                    const SizedBox(height: 12),
                    Text(error!,
                        style: const TextStyle(color: AppColors.errorRed)),
                  ],
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed:
                    submitting ? null : () => Navigator.pop(dialogContext),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: submitting
                    ? null
                    : () async {
                        final email = emailController.text.trim();
                        if (email.isEmpty || !email.contains('@')) {
                          setDialogState(
                              () => error = 'Enter a valid email address.');
                          return;
                        }
                        if (codeRequested &&
                            (otpController.text.trim().isEmpty ||
                                passwordController.text.isEmpty ||
                                confirmController.text.isEmpty)) {
                          setDialogState(() => error =
                              'Enter the code and both password fields.');
                          return;
                        }
                        if (codeRequested &&
                            passwordController.text != confirmController.text) {
                          setDialogState(
                              () => error = 'Passwords do not match.');
                          return;
                        }

                        setDialogState(() {
                          submitting = true;
                          error = null;
                        });
                        try {
                          if (!codeRequested) {
                            await ApiService.submit(null,
                                '/auth/forgot-password', {'email': email});
                            if (dialogContext.mounted) {
                              setDialogState(() {
                                codeRequested = true;
                                notice =
                                    'If a verified account exists, a reset code was sent to this email.';
                              });
                            }
                          } else {
                            await ApiService.submit(
                                null, '/auth/reset-password', {
                              'email': email,
                              'otp': otpController.text.trim(),
                              'newPassword': passwordController.text,
                              'confirmPassword': confirmController.text,
                            });
                            if (dialogContext.mounted)
                              Navigator.pop(dialogContext);
                            if (mounted) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                const SnackBar(
                                    content: Text(
                                        'Password reset. Sign in with your new password.')),
                              );
                            }
                          }
                        } catch (e) {
                          if (dialogContext.mounted) {
                            setDialogState(() => error =
                                e.toString().replaceFirst('Exception: ', ''));
                          }
                        } finally {
                          if (dialogContext.mounted)
                            setDialogState(() => submitting = false);
                        }
                      },
                child: Text(submitting
                    ? 'Please wait…'
                    : codeRequested
                        ? 'Reset password'
                        : 'Send code'),
              ),
            ],
          ),
        ),
      );
    } finally {
      emailController.dispose();
      otpController.dispose();
      passwordController.dispose();
      confirmController.dispose();
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthService>(context);

    return AccountLayout(
      form: Form(
        key: _formKey,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Demo account selector
            const Text('One-Tap Demo Credentials',
                style: TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
            const SizedBox(height: 10),
            LayoutBuilder(builder: (context, box) {
              const gap = 8.0;
              final columns = box.maxWidth < 280 ||
                      MediaQuery.textScalerOf(context).scale(13) > 16
                  ? 2
                  : 4;
              return Wrap(
                  spacing: gap,
                  runSpacing: gap,
                  children: _demoAccounts.map((demo) {
                    final selected = _activeDemoRole == demo.roleName;
                    return SizedBox(
                        width: (box.maxWidth - gap * (columns - 1)) / columns,
                        child: Tooltip(
                            message: demo.subtitle,
                            child: Semantics(
                                selected: selected,
                                child: OutlinedButton(
                                    onPressed: auth.isLoading
                                        ? null
                                        : () => _selectDemoAccount(demo),
                                    style: OutlinedButton.styleFrom(
                                        padding: const EdgeInsets.symmetric(
                                            vertical: 12, horizontal: 3),
                                        side: BorderSide(
                                            color: selected
                                                ? AppColors.secondaryGreen
                                                : AppColors.borderLight,
                                            width: selected ? 1.5 : 1),
                                        backgroundColor: selected
                                            ? AppColors.lightGreen
                                            : AppColors.surfaceWhite),
                                    child: Column(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          Icon(demo.icon,
                                              size: 24,
                                              color: AppColors.primaryGreen),
                                          const SizedBox(height: 6),
                                          Text(demo.label,
                                              style: TextStyle(
                                                  fontSize: 13,
                                                  fontWeight: FontWeight.w600,
                                                  color: selected
                                                      ? AppColors.primaryGreen
                                                      : AppColors.textBody))
                                        ])))));
                  }).toList());
            }),
            const SizedBox(height: 24),
            // Inline Error Banner
            if (auth.errorMessage != null) ...[
              AppErrorState(
                isCompact: true,
                message: auth.errorMessage!,
              ),
              const SizedBox(height: 16),
            ],

            // Phone Input
            TextFormField(
              controller: _phoneController,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(
                labelText: 'Mobile Phone Number',
                hintText: 'e.g. 9876543210',
                prefixIcon: Icon(Icons.phone_iphone_rounded,
                    color: AppColors.primaryGreen),
                helperText: 'Indian format (+91XXXXXXXXXX or 10 digits)',
              ),
              validator: (value) {
                if (value == null || value.trim().isEmpty) {
                  return 'Please enter phone number';
                }
                final normalized = ApiService.normalizePhone(value);
                if (!RegExp(r'^\+91[6-9]\d{9}$').hasMatch(normalized)) {
                  return 'Enter a valid 10-digit phone number';
                }
                return null;
              },
              onChanged: (_) {
                if (_activeDemoRole != null) {
                  setState(() => _activeDemoRole = null);
                }
              },
            ),
            const SizedBox(height: 16),

            // Password Input
            TextFormField(
              controller: _passwordController,
              obscureText: _obscurePassword,
              decoration: InputDecoration(
                labelText: 'Account Password',
                prefixIcon: const Icon(Icons.lock_outline_rounded,
                    color: AppColors.primaryGreen),
                suffixIcon: IconButton(
                  icon: Icon(
                    _obscurePassword
                        ? Icons.visibility_off_rounded
                        : Icons.visibility_rounded,
                    color: AppColors.textMuted,
                    size: 20,
                  ),
                  onPressed: () {
                    setState(() {
                      _obscurePassword = !_obscurePassword;
                    });
                  },
                ),
              ),
              validator: (value) {
                if (value == null || value.isEmpty) {
                  return 'Please enter password';
                }
                return null;
              },
              onChanged: (_) {
                if (_activeDemoRole != null) {
                  setState(() => _activeDemoRole = null);
                }
              },
            ),
            Align(
              alignment: Alignment.centerRight,
              child: TextButton(
                onPressed: _submitting ? null : _showPasswordRecovery,
                child: const Text('Forgot password?'),
              ),
            ),
            const SizedBox(height: 24),

            // Submit Button
            ElevatedButton(
              onPressed: auth.isLoading || _submitting ? null : _handleLogin,
              style: ElevatedButton.styleFrom(
                  minimumSize: const Size.fromHeight(54),
                  backgroundColor: AppColors.primaryGreen),
              child: auth.isLoading
                  ? const Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(
                            color: Colors.white,
                            strokeWidth: 2.2,
                          ),
                        ),
                        SizedBox(width: 12),
                        Text('Authenticating...'),
                      ],
                    )
                  : const Text('Sign In to AgriMove'),
            ),
            const SizedBox(height: 20),

            // Register Navigation Link
            Wrap(
              alignment: WrapAlignment.center,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                const Text(
                  "Don't have an account? ",
                  style: TextStyle(color: AppColors.textMuted, fontSize: 13),
                ),
                TextButton(
                  onPressed: auth.isLoading
                      ? null
                      : () async {
                          final registeredPhone = await Navigator.push<String>(
                            context,
                            MaterialPageRoute(
                                builder: (_) => const RegisterScreen()),
                          );
                          if (!mounted || registeredPhone == null) return;
                          if (_phoneController.text.trim().isEmpty &&
                              _passwordController.text.isEmpty) {
                            setState(() {
                              _activeDemoRole = null;
                              _phoneController.text = registeredPhone;
                            });
                          }
                        },
                  style: TextButton.styleFrom(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    minimumSize: Size.zero,
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  ),
                  child: const Text(
                    'Register Here',
                    style: TextStyle(
                      color: AppColors.primaryGreen,
                      fontWeight: FontWeight.bold,
                      fontSize: 13,
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _DemoAccount {
  final String roleName;
  final String label;
  final String phone;
  final IconData icon;
  final String subtitle;

  const _DemoAccount({
    required this.roleName,
    required this.label,
    required this.phone,
    required this.icon,
    required this.subtitle,
  });
}
