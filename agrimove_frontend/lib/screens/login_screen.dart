import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../services/auth_service.dart';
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
  final _phoneController = TextEditingController(text: '+919000000002');
  final _passwordController = TextEditingController(text: 'Password123!');
  bool _obscurePassword = true;
  String _activeDemoRole = 'FARMER';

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
      roleName: 'RECEIVER',
      label: 'Receiver',
      phone: '+919000000005',
      icon: Icons.warehouse_rounded,
      subtitle: 'BLR Produce Hub',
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

  void _selectDemoAccount(_DemoAccount demo) {
    setState(() {
      _activeDemoRole = demo.roleName;
      _phoneController.text = demo.phone;
      _passwordController.text = 'Password123!';
    });
  }

  Future<void> _handleLogin() async {
    if (_formKey.currentState!.validate()) {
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
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthService>(context);

    return Scaffold(
      backgroundColor: AppColors.backgroundLight,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
            child: MaxContentWidth(
              maxWidth: 480,
              padding: EdgeInsets.zero,
              child: Container(
                padding: const EdgeInsets.all(28.0),
                decoration: BoxDecoration(
                  color: AppColors.surfaceWhite,
                  borderRadius: BorderRadius.circular(AppDimensions.radiusXl),
                  border: Border.all(color: AppColors.borderLight),
                  boxShadow: AppShadows.elevatedShadow,
                ),
                child: Form(
                  key: _formKey,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      // Modern Brand Identity Header
                      Center(
                        child: Container(
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            color: AppColors.primaryGreen,
                            borderRadius: BorderRadius.circular(20),
                            boxShadow: [
                              BoxShadow(
                                color: AppColors.primaryGreen
                                    .withValues(alpha: 0.3),
                                blurRadius: 16,
                                offset: const Offset(0, 6),
                              ),
                            ],
                          ),
                          child: const Icon(
                            Icons.agriculture_rounded,
                            size: 44,
                            color: Colors.white,
                          ),
                        ),
                      ),
                      const SizedBox(height: 18),
                      const Center(
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              'Agri',
                              style: TextStyle(
                                fontSize: 26,
                                fontWeight: FontWeight.bold,
                                color: AppColors.primaryGreen,
                                letterSpacing: -0.5,
                              ),
                            ),
                            Text(
                              'Move',
                              style: TextStyle(
                                fontSize: 26,
                                fontWeight: FontWeight.bold,
                                color: AppColors.textDark,
                                letterSpacing: -0.5,
                              ),
                            ),
                            SizedBox(width: 8),
                            StatusBadge(
                              status: 'AVAILABLE',
                              customLabel: 'Logistics',
                              customColor: AppColors.secondaryGreen,
                              size: StatusBadgeSize.small,
                              showIcon: false,
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 6),
                      const Text(
                        'Smart Agricultural Transport & Supply Chain',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 13,
                          color: AppColors.textMuted,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                      const SizedBox(height: 28),

                      // Quick Demo Account Pill Selector
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: AppColors.backgroundLight,
                          borderRadius:
                              BorderRadius.circular(AppDimensions.radiusMd),
                          border: Border.all(color: AppColors.borderLight),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Row(
                              children: [
                                Icon(Icons.bolt_rounded,
                                    size: 16, color: AppColors.warningAmber),
                                SizedBox(width: 4),
                                Expanded(
                                  child: Text(
                                    'One-Tap Demo Credentials',
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.bold,
                                      color: AppColors.textDark,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Wrap(
                              spacing: 6,
                              runSpacing: 6,
                              children: _demoAccounts.map((demo) {
                                final isSelected =
                                    _activeDemoRole == demo.roleName;
                                return ChoiceChip(
                                  avatar: Icon(
                                    demo.icon,
                                    size: 14,
                                    color: isSelected
                                        ? Colors.white
                                        : AppColors.primaryGreen,
                                  ),
                                  label: Text(demo.label),
                                  labelStyle: TextStyle(
                                    fontSize: 12,
                                    fontWeight: isSelected
                                        ? FontWeight.bold
                                        : FontWeight.w500,
                                    color: isSelected
                                        ? Colors.white
                                        : AppColors.textDark,
                                  ),
                                  selected: isSelected,
                                  selectedColor: AppColors.primaryGreen,
                                  backgroundColor: AppColors.surfaceWhite,
                                  side: BorderSide(
                                    color: isSelected
                                        ? AppColors.primaryGreen
                                        : AppColors.borderLight,
                                  ),
                                  onSelected: (val) {
                                    if (val) _selectDemoAccount(demo);
                                  },
                                );
                              }).toList(),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 20),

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
                          helperText:
                              'Indian format (+91XXXXXXXXXX or 10 digits)',
                        ),
                        validator: (value) {
                          if (value == null || value.trim().isEmpty) {
                            return 'Please enter phone number';
                          }
                          final digits = value.replaceAll(RegExp(r'\D'), '');
                          if (digits.length < 10) {
                            return 'Enter a valid 10-digit phone number';
                          }
                          return null;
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
                      ),
                      const SizedBox(height: 24),

                      // Submit Button
                      ElevatedButton(
                        onPressed: auth.isLoading ? null : _handleLogin,
                        style: ElevatedButton.styleFrom(
                          minimumSize: const Size.fromHeight(50),
                          shape: RoundedRectangleBorder(
                            borderRadius:
                                BorderRadius.circular(AppDimensions.radiusMd),
                          ),
                        ),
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
                            style: TextStyle(
                                color: AppColors.textMuted, fontSize: 13),
                          ),
                          TextButton(
                            onPressed: () {
                              Navigator.push(
                                context,
                                MaterialPageRoute(
                                    builder: (_) => const RegisterScreen()),
                              );
                            },
                            style: TextButton.styleFrom(
                              padding:
                                  const EdgeInsets.symmetric(horizontal: 4),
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
              ),
            ),
          ),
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
