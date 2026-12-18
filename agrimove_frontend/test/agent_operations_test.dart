import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:farmer_logistics_mobile/services/auth_service.dart';
import 'package:farmer_logistics_mobile/screens/agent_dashboard.dart';
import 'package:farmer_logistics_mobile/theme/app_theme.dart';

class _Agent extends AuthService {
  @override
  String get token => 'test-agent';
}

void main() {
  testWidgets('Agent dashboard uses provider data across all tabs',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    tester.view.physicalSize = const Size(1440, 1000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final snapshot = Platform.environment['AGRIMOVE_TEST_SNAPSHOT'];
    final data = snapshot == null
        ? jsonEncode({
            'success': true,
            'data': {
              'bookings': [
                {
                  'id': 'test-booking',
                  'requestId': 'test-request',
                  'status': 'DELIVERED',
                  'cropName': 'Tomato',
                  'estimatedCost': 2800,
                  'amount': 2800,
                  'invoice': 'INV-TEST',
                  'payment': 'PAID',
                  'run': 'Karnataka demo',
                  'history': [],
                  'options': []
                }
              ],
              'vehicles': []
            }
          })
        : File(snapshot).readAsStringSync();
    final client = MockClient((r) async => http.Response(
        r.url.path.endsWith('operations') ? data : '{"success":true,"data":[]}',
        200));
    await http.runWithClient(() async {
      await tester.pumpWidget(ChangeNotifierProvider<AuthService>(
          create: (_) => _Agent(),
          child: MaterialApp(
              theme: AppTheme.lightTheme, home: const AgentDashboard())));
      await tester.pumpAndSettle();
      expect(find.text(snapshot == null ? '₹2800' : '₹14500'), findsOneWidget);
      expect(find.text('Available Drivers'), findsOneWidget);
      for (final label in [
        'Dispatch Console',
        'Active Shipments',
        'All Bookings',
        'Public Produce',
        'Fleet',
        'Invoices'
      ]) {
        final tab = find.widgetWithText(Tab, label);
        await tester.ensureVisible(tab);
        await tester.tap(tab);
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        if (label == 'Active Shipments' && snapshot != null) {
          expect(find.text('Live Tracking'), findsNWidgets(3));
          await tester.tap(find.text('Live Tracking').first);
          await tester.pumpAndSettle();
          expect(find.textContaining('Tracking history'), findsOneWidget);
          await tester.tap(find.byIcon(Icons.close).last);
          await tester.pumpAndSettle();
        }
        if (label == 'All Bookings') {
          await tester.enterText(find.byType(TextField), 'Tomato');
          await tester.pumpAndSettle();
          expect(find.textContaining('Tomato'), findsWidgets);
        }
      }
      expect(find.text('Paid'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
    }, () => client);
  });
}
