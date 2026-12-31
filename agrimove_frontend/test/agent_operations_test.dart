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
                },
                {
                  'id': 'untagged-pending-booking',
                  'requestId': 'untagged-pending-request',
                  'status': 'PENDING',
                  'cropName': 'Mango',
                  'origin': 'Chikkamagaluru',
                  'destination': 'Bengaluru',
                  'totalWeightKg': 100,
                  'estimatedCost': 0,
                  'options': []
                }
              ],
              'vehicles': []
            }
          })
        : File(snapshot).readAsStringSync();
    final client = MockClient((r) async {
      if (r.url.path.endsWith('/logistics-providers/me')) {
        return http.Response(
            '{"success":true,"data":{"provider":{"id":"provider-test","verificationStatus":"VERIFIED","isActive":true}}}',
            200);
      }
      return http.Response(
          r.url.path.endsWith('operations')
              ? data
              : '{"success":true,"data":[]}',
          200);
    });
    await http.runWithClient(() async {
      await tester.pumpWidget(ChangeNotifierProvider<AuthService>(
          create: (_) => _Agent(),
          child: MaterialApp(
              theme: AppTheme.lightTheme, home: const AgentDashboard())));
      await tester.pumpAndSettle();
      expect(find.textContaining(snapshot == null ? '2800' : '14500'),
          findsOneWidget);
      expect(find.text('Available Drivers'), findsOneWidget);
      if (snapshot == null) expect(find.textContaining('Mango'), findsWidgets);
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
          if (snapshot == null) {
            expect(find.textContaining('Showing 2 of 2'), findsOneWidget);
          }
          await tester.enterText(find.byType(TextField), 'Tomato');
          await tester.pumpAndSettle();
          expect(find.textContaining('Tomato'), findsWidgets);
        }
      }
      expect(find.text('Paid'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
    }, () => client);
  });

  testWidgets(
      'incoming requests show adaptive tariff and accept without manual pricing',
      (tester) async {
    SharedPreferences.setMockInitialValues({});
    tester.view.physicalSize = const Size(1440, 1000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    var quotationSent = false;
    double? submittedPrice;
    final requestData = {
      'id': 'incoming-request',
      'status': 'OPEN',
      'cropName': 'Mango',
      'quantityTonnes': 0.1,
      'pickupLocation': {'address': 'Chikkamagaluru'},
      'destination': {'address': 'Bengaluru Fresh Produce Hub'},
      'preferredVehicleType': 'TRUCK',
      'cropId': {'requiresRefrigeration': false},
      'deliveryDeadline': '2027-01-02T12:00:00.000Z',
    };
    final client = MockClient((r) async {
      if (r.url.path.endsWith('/logistics-providers/me')) {
        return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'provider': {
                  'id': 'provider-test',
                  'verificationStatus': 'VERIFIED',
                  'isActive': true,
                }
              }
            }),
            200);
      }
      if (r.url.path.endsWith('/bookings/operations')) {
        return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'bookings': [],
                'vehicles': [
                  {
                    'id': 'vehicle-test',
                    'licensePlate': 'TEST-001',
                    'make': 'Tata',
                    'model': 'Test Truck',
                    'status': 'AVAILABLE',
                    'vehicleType': 'TRUCK',
                    'capacityKg': 3000,
                    'capacity': {'weightTons': 3},
                  }
                ],
                'availableDriverCount': 1,
              }
            }),
            200);
      }
      if (r.url.path.endsWith('/transport-requests/quote')) {
        expect(jsonDecode(r.body)['preferredVehicleType'], 'TRUCK');
        return http.Response(
            jsonEncode({
              'success': true,
              'data': {
                'quote': {'totalFare': 1234.5}
              }
            }),
            200);
      }
      if (r.url.path.endsWith('/transport-requests')) {
        return http.Response(
            jsonEncode({
              'success': true,
              'data': [requestData],
            }),
            200);
      }
      if (r.url.path.endsWith('/quotations') && r.method == 'GET') {
        return http.Response(
            jsonEncode({
              'success': true,
              'data': quotationSent
                  ? [
                      {
                        'id': 'quote-test',
                        'transportRequestId': 'incoming-request',
                        'status': 'PENDING',
                      }
                    ]
                  : [],
            }),
            200);
      }
      if (r.url.path.endsWith('/quotations') && r.method == 'POST') {
        submittedPrice =
            (jsonDecode(r.body)['proposedPrice'] as num).toDouble();
        quotationSent = true;
        return http.Response(
            jsonEncode({
              'success': true,
              'data': {'quotation': {}}
            }),
            201);
      }
      return http.Response('{"success":true,"data":[]}', 200);
    });

    await http.runWithClient(() async {
      await tester.pumpWidget(ChangeNotifierProvider<AuthService>(
        create: (_) => _Agent(),
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          home: const AgentDashboard(),
        ),
      ));
      await tester.pumpAndSettle();
      expect(find.text('Incoming Transport Requests'), findsOneWidget);
      expect(find.textContaining('Estimated transportation tariff: ₹1234.50'),
          findsOneWidget);
      expect(find.text('Accept Request'), findsOneWidget);
      expect(find.text('Reject Request'), findsOneWidget);
      expect(find.text('Submit quotation'), findsNothing);
      expect(find.text('Price in INR'), findsNothing);

      await tester.ensureVisible(find.text('Accept Request'));
      await tester.tap(find.text('Accept Request'));
      await tester.pumpAndSettle();
      expect(submittedPrice, 1234.5);
      expect(find.text('Quotation sent · awaiting Farmer'), findsOneWidget);
    }, () => client);
  });
}
