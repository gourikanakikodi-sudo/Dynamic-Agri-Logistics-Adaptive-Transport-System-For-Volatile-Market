import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/user.dart';
import '../services/auth_service.dart';
import '../services/api_service.dart';
import '../theme/app_theme.dart';
import '../widgets/widgets.dart';

class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key});

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final _formKey = GlobalKey<FormState>();
  final _fullNameController = TextEditingController();
  final _phoneController = TextEditingController();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _obscurePassword = true;
  UserRole _selectedRole = UserRole.farmer;

  final List<_RoleOption> _roleOptions = const [
    _RoleOption(
      role: UserRole.farmer,
      title: 'Farmer',
      subtitle: 'List produce & book freight',
      icon: Icons.agriculture_rounded,
    ),
    _RoleOption(
      role: UserRole.agent,
      title: 'Agent',
      subtitle: 'Broker loads & assign trips',
      icon: Icons.business_center_rounded,
    ),
    _RoleOption(
      role: UserRole.driver,
      title: 'Driver',
      subtitle: 'Fleet transport & delivery',
      icon: Icons.local_shipping_rounded,
    ),
  ];

  @override
  void dispose() {
    _fullNameController.dispose();
    _phoneController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _handleRegister() async {
    if (_formKey.currentState!.validate()) {
      FocusScope.of(context).unfocus();
      final auth = Provider.of<AuthService>(context, listen: false);
      final success = await auth.register(
        fullName: _fullNameController.text.trim(),
        phone: _phoneController.text.trim(),
        email: _emailController.text.trim().isEmpty
            ? null
            : _emailController.text.trim(),
        password: _passwordController.text,
        role: _selectedRole,
      );

      if (success && mounted) {
        final code = TextEditingController();
        final email = _emailController.text.trim();
        String? message;
        final verified = await showDialog<bool>(
            context: context,
            builder: (ctx) => StatefulBuilder(
                builder: (ctx, update) => AlertDialog(
                        title: const Text('Verify email'),
                        content: TextField(
                            controller: code,
                            keyboardType: TextInputType.number,
                            decoration: InputDecoration(
                                labelText: 'Email verification code',
                                helperText: email,
                                errorText: message,
                                errorMaxLines: 3)),
                        actions: [
                          TextButton(
                              onPressed: () async {
                                try {
                                  await ApiService.submit(null,
                                      '/auth/resend-otp', {'email': email});
                                  if (ctx.mounted) update(() => message = null);
                                } catch (e) {
                                  if (ctx.mounted)
                                    update(() => message = e.toString());
                                }
                              },
                              child: const Text('Resend')),
                          FilledButton(
                              onPressed: () async {
                                try {
                                  await ApiService.submit(
                                      null, '/auth/verify-email', {
                                    'email': email,
                                    'otp': code.text.trim()
                                  });
                                  if (ctx.mounted) Navigator.pop(ctx, true);
                                } catch (e) {
                                  if (ctx.mounted)
                                    update(() => message = e.toString());
                                }
                              },
                              child: const Text('Verify'))
                        ])));
        if (mounted && verified == true) {
          Navigator.pop(context, _phoneController.text.trim());
        }
      } else if (mounted && auth.errorMessage != null) {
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
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthService>(context);

    return AccountLayout(
      register: true,
      form: Form(
        key: _formKey,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Role Selection Section
            const Text(
              'Select Your Role *',
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.bold,
                color: AppColors.textDark,
              ),
            ),
            const SizedBox(height: 10),
            LayoutBuilder(
                builder: (context, box) =>
                    Wrap(spacing: 10, runSpacing: 10, children: [
                      for (final option in _roleOptions)
                        SizedBox(
                            width: box.maxWidth < 245
                                ? box.maxWidth
                                : (box.maxWidth - 10) / 2,
                            child: Material(
                                color: _selectedRole == option.role
                                    ? AppColors.lightGreen
                                    : AppColors.cream,
                                shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(20),
                                    side: BorderSide(
                                        color: _selectedRole == option.role
                                            ? AppColors.charcoal
                                            : Colors.transparent,
                                        width: 1.5)),
                                child: InkWell(
                                    borderRadius: BorderRadius.circular(20),
                                    onTap: () => setState(
                                        () => _selectedRole = option.role),
                                    child: Padding(
                                        padding: const EdgeInsets.all(13),
                                        child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Row(children: [
                                                Icon(option.icon, size: 19),
                                                const Spacer(),
                                                Icon(
                                                    _selectedRole == option.role
                                                        ? Icons
                                                            .check_circle_rounded
                                                        : Icons.circle_outlined,
                                                    size: 16)
                                              ]),
                                              const SizedBox(height: 6),
                                              Text(option.title,
                                                  style: const TextStyle(
                                                      fontWeight:
                                                          FontWeight.bold,
                                                      fontSize: 15)),
                                              if (box.maxWidth >= 420)
                                                Text(option.subtitle,
                                                    style: const TextStyle(
                                                        fontSize: 12,
                                                        color: AppColors
                                                            .textMuted))
                                            ])))))
                    ])),
            const SizedBox(height: 22),
            // Inline Error Banner
            if (auth.errorMessage != null) ...[
              AppErrorState(
                isCompact: true,
                message: auth.errorMessage!,
              ),
              const SizedBox(height: 16),
            ],

            // Full Name
            TextFormField(
              controller: _fullNameController,
              textCapitalization: TextCapitalization.words,
              decoration: const InputDecoration(
                labelText: 'Full Name *',
                hintText: 'e.g. Ramesh Patil',
                prefixIcon: Icon(Icons.person_outline_rounded,
                    color: AppColors.primaryGreen),
              ),
              validator: (val) {
                if (val == null || val.trim().isEmpty) {
                  return 'Please enter your full name';
                }
                return null;
              },
            ),
            const SizedBox(height: 16),

            // Phone Number
            TextFormField(
              controller: _phoneController,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(
                labelText: 'Mobile Phone Number *',
                hintText: '+919876543210',
                prefixIcon: Icon(Icons.phone_iphone_rounded,
                    color: AppColors.primaryGreen),
                helperText: 'Indian mobile format with or without +91',
              ),
              validator: (val) {
                if (val == null || val.trim().isEmpty) {
                  return 'Please enter mobile number';
                }
                final normalized = ApiService.normalizePhone(val);
                if (!RegExp(r'^\+91[6-9]\d{9}$').hasMatch(normalized)) {
                  return 'Please enter a valid 10-digit number';
                }
                return null;
              },
            ),
            const SizedBox(height: 16),

            // Email verification
            TextFormField(
              controller: _emailController,
              validator: (value) => value?.contains('@') == true
                  ? null
                  : 'Enter your email for verification',
              keyboardType: TextInputType.emailAddress,
              decoration: const InputDecoration(
                labelText: 'Email Address',
                hintText: 'name@agri.com',
                prefixIcon: Icon(Icons.mail_outline_rounded,
                    color: AppColors.primaryGreen),
              ),
            ),
            const SizedBox(height: 16),

            // Password
            TextFormField(
              controller: _passwordController,
              obscureText: _obscurePassword,
              decoration: InputDecoration(
                labelText: 'Account Password (min. 8 characters) *',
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
              validator: (val) {
                if (val == null || val.isEmpty) {
                  return 'Please enter a password';
                }
                if (val.length < 8) {
                  return 'Password must be at least 8 characters';
                }
                if (!RegExp(r'^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)').hasMatch(val)) {
                  return 'Use uppercase, lowercase, and a number';
                }
                return null;
              },
            ),
            const SizedBox(height: 28),

            // Submit Button
            ElevatedButton(
              onPressed: auth.isLoading ? null : _handleRegister,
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
                        Text('Creating Account...'),
                      ],
                    )
                  : const Text('Complete Registration'),
            ),
            const SizedBox(height: 16),

            // Return to Login Link
            Wrap(
              alignment: WrapAlignment.center,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                const Text(
                  'Already registered? ',
                  style: TextStyle(color: AppColors.textMuted, fontSize: 13),
                ),
                TextButton(
                  onPressed: () => Navigator.pop(context),
                  style: TextButton.styleFrom(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    minimumSize: Size.zero,
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  ),
                  child: const Text(
                    'Sign In',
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

class _RoleOption {
  final UserRole role;
  final String title;
  final String subtitle;
  final IconData icon;

  const _RoleOption({
    required this.role,
    required this.title,
    required this.subtitle,
    required this.icon,
  });
}
