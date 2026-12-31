import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:farmer_logistics_mobile/services/auth_service.dart';
import 'package:farmer_logistics_mobile/theme/app_theme.dart';
import 'package:farmer_logistics_mobile/models/trip.dart';
import 'package:farmer_logistics_mobile/screens/login_screen.dart';
import 'package:farmer_logistics_mobile/screens/register_screen.dart';
import 'package:farmer_logistics_mobile/screens/agent_dashboard.dart';
import 'package:farmer_logistics_mobile/screens/admin_dashboard.dart';
import 'package:farmer_logistics_mobile/screens/farmer_dashboard.dart';
import 'package:farmer_logistics_mobile/screens/driver_dashboard.dart';
import 'package:farmer_logistics_mobile/screens/trip_detail_screen.dart';
import 'package:farmer_logistics_mobile/screens/live_tracking_screen.dart';

class _Session extends AuthService {
  @override
  String get token => 'widget-test';
}

const sample = {
  'id': 'test-booking-1234',
  'cropName': 'Rice (Paddy)',
  'totalWeightKg': 2000,
  'origin': 'Mysuru APMC yard',
  'destination': 'Bengaluru wholesale market',
  'estimatedCost': 5500,
  'status': 'IN_TRANSIT',
  'driverName': 'Mahesh Urs',
  'vehiclePlate': 'KA09MJ4821',
  'vehicleType': 'MINI_TRUCK',
  'history': [],
  'options': [],
  'tripId': 'test-trip-1234',
  'requestId': 'test-request-1234',
  'bookingId': 'test-booking-1234',
  'driverId': 'driver',
  'vehicleId': 'vehicle',
  'price': 5500,
  'assignedAt': '2026-12-18T04:00:00Z'
};

final client = MockClient(respond);

Future<http.Response> respond(http.Request req) async {
  final path = req.url.path;
  final Object data = switch (path.split('/').last) {
    'operations' => {
        'bookings': [
          sample,
          {
            ...sample,
            'id': 'another-booking',
            'requestId': 'another-request',
            'tripId': null,
            'status': 'PENDING'
          }
        ],
        'vehicles': [
          {
            'id': 'veh',
            'licensePlate': 'KA09MJ4821',
            'capacityKg': 2300,
            'make': 'Tata',
            'model': '407 Gold',
            'status': 'IN_SERVICE',
            'vehicleType': 'MINI_TRUCK',
            'driverName': 'Mahesh Urs',
            'availability': 'ON_TRIP',
            'reservations': []
          }
        ]
      },
    'listings' => [
        for (final (i, name)
            in ['Rice (Paddy)', 'Sugarcane', 'Banana', 'Ragi'].indexed)
          {
            'id': 'lot-$i',
            'cropType': name,
            'quantityKg': (i + 1) * 500,
            'askingPricePerKg': i == 1 ? 3.5 : 25,
            'location': 'Mysuru, Karnataka',
            'status': 'AVAILABLE',
            'harvestDate': '2026-12-18'
          }
      ],
    'bookings' || 'trips' => [sample],
    'test-trip-1234' => path.contains('tracking') ? [] : {'trip': sample},
    'quote' => {
        'quote': {'totalFare': 5500}
      },
    _ => []
  };
  return http.Response(jsonEncode({'success': true, 'data': data}), 200);
}

void main() {
  for (final width in [320, 768, 1366]) {
    testWidgets('Responsive layouts at $width px', (t) async {
      SharedPreferences.setMockInitialValues({});
      t.view.devicePixelRatio = 1;
      t.view.physicalSize = Size(width.toDouble(), width == 320 ? 700 : 900);
      addTearDown(t.view.resetPhysicalSize);
      addTearDown(t.view.resetDevicePixelRatio);
      final issues = <String>[];
      void check(String name) {
        final error = t.takeException();
        if (error != null) issues.add('$name $error');
      }

      final screens = <String, Widget>{
        'login': const LoginScreen(),
        'register': const RegisterScreen(),
        'farmer': const FarmerDashboard(),
        'agent': const AgentDashboard(),
        'driver': const DriverDashboard(),
        'admin': const AdminDashboard(),
        'tracking': const LiveTrackingScreen(tripId: 'test-trip-1234'),
        'details': TripDetailScreen(trip: TripAssignment.fromJson(sample))
      };
      await http.runWithClient(() async {
        for (final entry in screens.entries) {
          final key = GlobalKey();
          await t.pumpWidget(RepaintBoundary(
              key: key,
              child: ChangeNotifierProvider<AuthService>(
                  create: (_) => _Session(),
                  child: MaterialApp(
                      debugShowCheckedModeBanner: false,
                      theme: AppTheme.lightTheme,
                      home: entry.value))));
          await t.pumpAndSettle();
          check(entry.key);
          for (final title in switch (entry.key) {
            'agent' => [
                'Dispatch Console',
                'Active Shipments',
                'All Bookings',
                'Public Produce',
                'Fleet',
                'Invoices'
              ],
            'farmer' => ['Request Freight', 'Bookings'],
            _ => <String>[]
          }) {
            final tab = find.widgetWithText(Tab, title);
            await t.ensureVisible(tab);
            await t.tap(tab);
            await t.pumpAndSettle();
            check(title);
          }
          await t.pumpWidget(const SizedBox.shrink());
        }
        expect(issues, isEmpty);
      }, () => client);
    });
  }
}
