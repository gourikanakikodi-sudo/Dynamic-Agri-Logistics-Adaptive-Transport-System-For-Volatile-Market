import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:farmer_logistics_mobile/services/auth_service.dart';
import 'package:farmer_logistics_mobile/theme/app_theme.dart';
import 'package:farmer_logistics_mobile/screens/login_screen.dart';
import 'package:farmer_logistics_mobile/screens/register_screen.dart';
import 'package:farmer_logistics_mobile/services/api_service.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  Widget createAuthTestApp(Widget child) {
    return ChangeNotifierProvider(
      create: (_) => AuthService(),
      child: MaterialApp(
        theme: AppTheme.lightTheme,
        home: child,
      ),
    );
  }

  testWidgets('LoginScreen renders brand identity, demo selector and inputs',
      (tester) async {
    await tester.pumpWidget(createAuthTestApp(const LoginScreen()));
    await tester.pumpAndSettle();

    // Verify brand identity
    expect(find.text('Agri'), findsOneWidget);
    expect(find.text('Move'), findsOneWidget);
    expect(find.text('Smart Agricultural Transport & Supply Chain'),
        findsOneWidget);

    // Verify demo selector section
    expect(find.text('One-Tap Demo Credentials'), findsOneWidget);
    expect(find.text('Farmer'), findsOneWidget);
    expect(find.text('Agent'), findsOneWidget);
    expect(find.text('Driver'), findsOneWidget);
    expect(find.text('Receiver'), findsNothing);
    expect(find.text('Admin'), findsOneWidget);

    // Verify input fields
    expect(find.text('Mobile Phone Number'), findsOneWidget);
    expect(find.text('Account Password'), findsOneWidget);
    expect(find.text('Sign In to AgriMove'), findsOneWidget);
    expect(find.text('Register Here'), findsOneWidget);
  });

  testWidgets('each selected demo account fills its existing credentials',
      (tester) async {
    await tester.pumpWidget(createAuthTestApp(const LoginScreen()));
    await tester.pumpAndSettle();

    expect(find.text('+919000000002'), findsNothing);
    expect(find.text('Password123!'), findsNothing);

    for (final demo in {
      'Farmer': '+919000000002',
      'Agent': '+919000000003',
      'Driver': '+919000000004',
      'Admin': '+919000000001',
    }.entries) {
      await tester.tap(find.text(demo.key));
      await tester.pumpAndSettle();
      final fields =
          tester.widgetList<TextFormField>(find.byType(TextFormField)).toList();
      expect(fields[0].controller?.text, demo.value);
      expect(fields[1].controller?.text, 'Password123!');
      expect(find.text('Use demo credentials?'), findsNothing);
    }
  });

  testWidgets('manual credentials are never replaced by demo selection',
      (tester) async {
    await tester.pumpWidget(createAuthTestApp(const LoginScreen()));
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextFormField).first, '9876543210');
    await tester.tap(find.text('Farmer'));
    await tester.pumpAndSettle();
    expect(
        find.text(
            'Clear your entered credentials before choosing a demo account.'),
        findsOneWidget);
    await tester.pumpAndSettle();
    expect(find.text('9876543210'), findsOneWidget);
    expect(find.text('+919000000002'), findsNothing);
  });

  testWidgets('login exposes the OTP password recovery form', (tester) async {
    await tester.pumpWidget(createAuthTestApp(const LoginScreen()));
    await tester.pumpAndSettle();

    expect(find.text('Forgot password?'), findsOneWidget);
    await tester.ensureVisible(find.text('Forgot password?'));
    await tester.tap(find.text('Forgot password?'));
    await tester.pumpAndSettle();

    expect(find.text('Reset password'), findsOneWidget);
    expect(find.text('Email address'), findsOneWidget);
    expect(find.text('Send code'), findsOneWidget);
  });

  test('Indian phone normalization accepts supported registration formats', () {
    expect(ApiService.normalizePhone('9876543210'), '+919876543210');
    expect(ApiService.normalizePhone('+91 98765 43210'), '+919876543210');
    expect(ApiService.normalizePhone('0091 98765 43210'), '+919876543210');
    expect(ApiService.normalizePhone('09876543210'), '+919876543210');
  });

  testWidgets('Password visibility toggle functions on LoginScreen',
      (tester) async {
    await tester.pumpWidget(createAuthTestApp(const LoginScreen()));
    await tester.pumpAndSettle();

    final toggleFinder = find.byIcon(Icons.visibility_off_rounded);
    expect(toggleFinder, findsOneWidget);

    await tester.tap(toggleFinder);
    await tester.pumpAndSettle();

    expect(find.byIcon(Icons.visibility_rounded), findsOneWidget);
  });

  testWidgets('RegisterScreen renders role selector grid and form fields',
      (tester) async {
    await tester.pumpWidget(createAuthTestApp(const RegisterScreen()));
    await tester.pumpAndSettle();

    expect(find.text('Create AgriMove Account'), findsOneWidget);
    expect(find.text('Join AgriMove Platform'), findsOneWidget);
    expect(find.text('Select Your Role *'), findsOneWidget);

    // Verify role cards exist
    expect(find.text('Farmer'), findsOneWidget);
    expect(find.text('Agent'), findsOneWidget);
    expect(find.text('Driver'), findsOneWidget);
    expect(find.text('Receiver'), findsNothing);

    // Tap Driver role
    await tester.tap(find.text('Driver'));
    await tester.pumpAndSettle();

    // Form inputs
    expect(find.text('Full Name *'), findsOneWidget);
    expect(find.text('Mobile Phone Number *'), findsOneWidget);
    expect(find.text('Email Address'), findsOneWidget);
    expect(find.text('Account Password (min. 8 characters) *'), findsOneWidget);
    expect(find.text('Complete Registration'), findsOneWidget);
    expect(find.text('Sign In'), findsOneWidget);
  });
}
