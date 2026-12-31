import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:farmer_logistics_mobile/models/trip.dart';
import 'package:farmer_logistics_mobile/screens/trip_detail_screen.dart';
import 'package:farmer_logistics_mobile/services/auth_service.dart';
import 'package:farmer_logistics_mobile/theme/app_theme.dart';
import 'responsive_screens_test.dart' as fixtures;

class _Session extends AuthService {
  @override
  String get token => 'test-session';
}

void main() {
  testWidgets(
      'Driver advances assigned cargo through pickup, tracking and proof of delivery',
      (t) async {
    SharedPreferences.setMockInitialValues({});
    t.view.devicePixelRatio = 1;
    t.view.physicalSize = const Size(390, 844);
    addTearDown(t.view.resetPhysicalSize);
    addTearDown(t.view.resetDevicePixelRatio);
    final trip = {
      ...fixtures.sample,
      'id': 'test-trip-1234',
      'workflowStage': 'ASSIGNED'
    };
    final updates = <Map<String, dynamic>>[];
    final events = <String>[];
    final client = MockClient((req) async {
      http.Response ok(Object data) =>
          http.Response(jsonEncode({'success': true, 'data': data}), 200,
              headers: {'content-type': 'application/json; charset=utf-8'});
      if (req.method == 'PATCH' &&
          req.url.path.endsWith('/trips/test-trip-1234/status')) {
        final body = jsonDecode(req.body) as Map<String, dynamic>;
        updates.add(body);
        trip['workflowStage'] = body['workflowStage'];
        return ok({'trip': trip});
      }
      if (req.method == 'POST' && req.url.path.endsWith('/tracking')) {
        final body = jsonDecode(req.body);
        events.add(body['eventType']);
        return ok({'tracking': body});
      }
      if (req.url.path.endsWith('/trips/test-trip-1234'))
        return ok({'trip': trip});
      return fixtures.respond(req);
    });
    await http.runWithClient(() async {
      await t.pumpWidget(ChangeNotifierProvider<AuthService>(
          create: (_) => _Session(),
          child: MaterialApp(
              theme: AppTheme.lightTheme,
              home: TripDetailScreen(trip: TripAssignment.fromJson(trip)))));
      await t.pumpAndSettle();
      const stages = {
        'EN_ROUTE_PICKUP': 'Head to Pickup',
        'AT_PICKUP': 'Arrived at Pickup Location',
        'PICKED_UP': 'Confirm Cargo Loaded',
        'IN_TRANSIT': 'Start Transit',
        'ARRIVED': 'Arrived at Delivery Point',
        'AT_DELIVERY': 'Ready to Hand Over Cargo',
        'DELIVERED': 'Confirm Cargo Delivered'
      };
      const proof = 'https://example.org/receipt.jpg';
      for (final stage in stages.entries) {
        final action = find.textContaining(stage.value);
        expect(action, findsOneWidget);
        await t.pumpAndSettle();
        await t.tap(action);
        await t.pumpAndSettle();
        if (stage.key == 'DELIVERED') {
          await t.enterText(
              find.widgetWithText(TextFormField, 'Delivered quantity (kg) *'),
              '2000');
          await t.enterText(
              find.widgetWithText(TextFormField, 'Proof of delivery URL *'),
              proof);
          await t.pumpAndSettle();
        }
        await t.tap(find.text('Confirm Update'));
        await t.pumpAndSettle();
        expect(find.textContaining('Failed to update'), findsNothing);
        expect(updates.last['workflowStage'], stage.key);
        await t.pump(const Duration(seconds: 5));
        await t.pumpAndSettle();
      }
      expect(updates.length, 7);
      expect(
          events,
          containsAllInOrder(
              ['AT_PICKUP', 'PICKED_UP', 'IN_TRANSIT', 'NEAR_DEST']));
      expect(updates.last['proofUrl'], proof);
      expect(updates.last['deliveredQuantityKg'], 2000);
      expect(find.text('Confirm Cargo Delivered'), findsNothing);
    }, () => client);
  });
}
