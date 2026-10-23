import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:agrimove_frontend/core/constants.dart';
import 'package:agrimove_frontend/core/storage_keys.dart';
import 'package:agrimove_frontend/core/auth_service.dart';
import 'package:agrimove_frontend/main.dart';

Widget _buildTestApp() {
  return MaterialApp(
    routes: {
      '/': (_) => const SplashRouter(),
      AppRoutes.login: (_) => const Scaffold(body: Text('Login Screen')),
      AppRoutes.farmer: (_) => const Scaffold(body: Text('Farmer Screen')),
      AppRoutes.logisticsProvider: (_) =>
          const Scaffold(body: Text('Logistics Screen')),
      AppRoutes.driver: (_) => const Scaffold(body: Text('Driver Screen')),
      AppRoutes.admin: (_) => const Scaffold(body: Text('Admin Screen')),
      AppRoutes.buyer: (_) => const Scaffold(body: Text('Buyer Screen')),
      AppRoutes.agent: (_) => const Scaffold(body: Text('Agent Screen')),
    },
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('SplashRouter Role-Based Routing Tests', () {
    testWidgets('Unauthenticated session routes to login screen',
        (tester) async {
      FlutterSecureStorage.setMockInitialValues({});

      await tester.pumpWidget(_buildTestApp());
      await tester.pumpAndSettle();

      expect(find.text('Login Screen'), findsOneWidget);
    });

    testWidgets('Authenticated FARMER session routes to farmer dashboard',
        (tester) async {
      FlutterSecureStorage.setMockInitialValues({
        StorageKeys.accessToken: 'mock_access_token',
        StorageKeys.userRole: UserRole.farmer,
      });

      await tester.pumpWidget(_buildTestApp());
      await tester.pumpAndSettle();

      expect(find.text('Farmer Screen'), findsOneWidget);
    });

    testWidgets(
        'Authenticated LOGISTICS_PROVIDER session routes to provider dashboard',
        (tester) async {
      FlutterSecureStorage.setMockInitialValues({
        StorageKeys.accessToken: 'mock_access_token',
        StorageKeys.userRole: UserRole.logisticsProvider,
      });

      await tester.pumpWidget(_buildTestApp());
      await tester.pumpAndSettle();

      expect(find.text('Logistics Screen'), findsOneWidget);
    });

    testWidgets('Authenticated DRIVER session routes to driver dashboard',
        (tester) async {
      FlutterSecureStorage.setMockInitialValues({
        StorageKeys.accessToken: 'mock_access_token',
        StorageKeys.userRole: UserRole.driver,
      });

      await tester.pumpWidget(_buildTestApp());
      await tester.pumpAndSettle();

      expect(find.text('Driver Screen'), findsOneWidget);
    });

    testWidgets('Authenticated ADMIN session routes to admin dashboard',
        (tester) async {
      FlutterSecureStorage.setMockInitialValues({
        StorageKeys.accessToken: 'mock_access_token',
        StorageKeys.userRole: UserRole.admin,
      });

      await tester.pumpWidget(_buildTestApp());
      await tester.pumpAndSettle();

      expect(find.text('Admin Screen'), findsOneWidget);
    });

    testWidgets('Authenticated BUYER session routes to buyer dashboard',
        (tester) async {
      FlutterSecureStorage.setMockInitialValues({
        StorageKeys.accessToken: 'mock_access_token',
        StorageKeys.userRole: UserRole.buyer,
      });

      await tester.pumpWidget(_buildTestApp());
      await tester.pumpAndSettle();

      expect(find.text('Buyer Screen'), findsOneWidget);
    });

    testWidgets('Authenticated AGENT session routes to agent dashboard',
        (tester) async {
      FlutterSecureStorage.setMockInitialValues({
        StorageKeys.accessToken: 'mock_access_token',
        StorageKeys.userRole: UserRole.agent,
      });

      await tester.pumpWidget(_buildTestApp());
      await tester.pumpAndSettle();

      expect(find.text('Agent Screen'), findsOneWidget);
    });
  });

  group('AuthService Storage Helper Tests', () {
    test('isLoggedIn returns true when accessToken is stored', () async {
      FlutterSecureStorage.setMockInitialValues({
        StorageKeys.accessToken: 'valid_jwt_token',
      });

      final loggedIn = await AuthService.isLoggedIn();
      expect(loggedIn, isTrue);
    });

    test('isLoggedIn returns false when accessToken is missing', () async {
      FlutterSecureStorage.setMockInitialValues({});

      final loggedIn = await AuthService.isLoggedIn();
      expect(loggedIn, isFalse);
    });

    test('getRole retrieves stored user role', () async {
      FlutterSecureStorage.setMockInitialValues({
        StorageKeys.userRole: 'FARMER',
      });

      final role = await AuthService.getRole();
      expect(role, equals('FARMER'));
    });
  });
}
