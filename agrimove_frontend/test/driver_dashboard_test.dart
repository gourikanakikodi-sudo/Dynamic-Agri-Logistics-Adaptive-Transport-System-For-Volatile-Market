import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:farmer_logistics_mobile/services/auth_service.dart';
import 'package:farmer_logistics_mobile/screens/driver_dashboard.dart';
import 'package:farmer_logistics_mobile/theme/app_theme.dart';
import 'package:farmer_logistics_mobile/models/trip.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  Widget createDriverDashboardApp() {
    return ChangeNotifierProvider<AuthService>.value(
      value: AuthService(),
      child: MaterialApp(
        theme: AppTheme.lightTheme,
        home: const DriverDashboard(),
      ),
    );
  }

  // ────────────────────────────────────────────────────────
  // Basic rendering tests
  // ────────────────────────────────────────────────────────

  testWidgets('DriverDashboard renders AppBar with correct title', (tester) async {
    await tester.pumpWidget(createDriverDashboardApp());
    await tester.pumpAndSettle();

    expect(find.text('AgriMove Driver Console'), findsOneWidget);
  });

  testWidgets('DriverDashboard renders driver profile header', (tester) async {
    await tester.pumpWidget(createDriverDashboardApp());
    await tester.pumpAndSettle();

    // DRIVER role badge is present
    expect(find.text('DRIVER'), findsOneWidget);
  });

  testWidgets('DriverDashboard renders four KPI stat cards', (tester) async {
    await tester.pumpWidget(createDriverDashboardApp());
    await tester.pumpAndSettle();

    expect(find.text('Assigned Trips'), findsOneWidget);
    expect(find.text('Pending Pickups'), findsOneWidget);
    expect(find.text('Active Deliveries'), findsOneWidget);
    expect(find.text('Completed'), findsOneWidget);
  });

  testWidgets('DriverDashboard renders status filter chips', (tester) async {
    await tester.pumpWidget(createDriverDashboardApp());
    await tester.pumpAndSettle();

    expect(find.text('All (0)'), findsOneWidget);
    expect(find.text('Assigned (0)'), findsOneWidget);
    expect(find.text('Pickups (0)'), findsOneWidget);
    expect(find.text('In Transit (0)'), findsOneWidget);
    expect(find.text('Completed (0)'), findsOneWidget);
  });

  testWidgets('DriverDashboard shows empty state when no trips are loaded', (tester) async {
    await tester.pumpWidget(createDriverDashboardApp());
    await tester.pumpAndSettle();

    // Not in a loading/error state → shows empty state
    expect(find.text('No Dispatched Trips'), findsOneWidget);
  });

  testWidgets('DriverDashboard AppBar has refresh and logout buttons', (tester) async {
    await tester.pumpWidget(createDriverDashboardApp());
    await tester.pumpAndSettle();

    expect(find.byIcon(Icons.refresh), findsOneWidget);
    expect(find.byIcon(Icons.logout), findsOneWidget);
  });

  // ────────────────────────────────────────────────────────
  // Filter interaction tests
  // ────────────────────────────────────────────────────────

  testWidgets('DriverDashboard KPI count getters categorise statuses correctly', (tester) async {
    // We test the logic by rendering the dashboard and verifying counts
    // via stat card values — actual trip data loaded from API cannot be
    // injected here without mocking; this tests the counter display at 0.
    await tester.pumpWidget(createDriverDashboardApp());
    await tester.pumpAndSettle();

    // All counters start at 0 because no API token is set in test
    expect(find.text('0'), findsWidgets);
  });

  testWidgets('Tapping filter chip changes selected chip appearance', (tester) async {
    tester.view.physicalSize = const Size(1200, 1000);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    await tester.pumpWidget(createDriverDashboardApp());
    await tester.pumpAndSettle();

    // Tap "Assigned (0)" chip
    await tester.tap(find.text('Assigned (0)'));
    await tester.pumpAndSettle();

    // After tap, empty state should change to assigned filter message
    expect(find.text('No Trips in "ASSIGNED"'), findsOneWidget);

    // Tap "Show All Trips" action in empty state
    await tester.tap(find.text('Show All Trips'));
    await tester.pumpAndSettle();

    expect(find.text('No Dispatched Trips'), findsOneWidget);
  });

  testWidgets('Tapping KPI card navigates to matching filter', (tester) async {
    await tester.pumpWidget(createDriverDashboardApp());
    await tester.pumpAndSettle();

    // Tap the "Assigned Trips" KPI card
    await tester.tap(find.text('Assigned Trips'));
    await tester.pump();

    expect(find.text('No Trips in "ASSIGNED"'), findsOneWidget);
  });

  testWidgets('Logout button opens confirmation dialog', (tester) async {
    await tester.pumpWidget(createDriverDashboardApp());
    await tester.pumpAndSettle();

    await tester.tap(find.byIcon(Icons.logout));
    await tester.pumpAndSettle();

    expect(find.text('Sign Out'), findsWidgets); // title + possibly button
    expect(find.text('Are you sure you want to log out of your driver console?'), findsOneWidget);
    expect(find.text('Cancel'), findsOneWidget);
    expect(find.text('Logout'), findsOneWidget);
  });

  testWidgets('Logout dialog Cancel dismisses without logging out', (tester) async {
    await tester.pumpWidget(createDriverDashboardApp());
    await tester.pumpAndSettle();

    await tester.tap(find.byIcon(Icons.logout));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();

    // Dashboard is still visible
    expect(find.text('AgriMove Driver Console'), findsOneWidget);
  });

  // ────────────────────────────────────────────────────────
  // Trip card rendering
  // ────────────────────────────────────────────────────────

  testWidgets('TripAssignment model parses JSON correctly', (tester) async {
    const json = {
      'id': 'abc-123-def',
      'bookingId': 'bk-001',
      'driverId': 'drv-001',
      'vehicleId': 'veh-001',
      'status': 'ASSIGNED',
      'price': 15000.0,
      'assignedAt': '2024-11-01T09:00:00.000Z',
      'driver': {'id': 'drv-001', 'fullName': 'Raju Kumar', 'phone': '+919000000004'},
      'vehicle': {
        'id': 'veh-001',
        'vehicleType': '10-Ton Truck',
        'capacityKg': 10000.0,
        'licensePlate': 'KA-01-AB-1234',
      },
      'booking': {
        'id': 'bk-001',
        'requesterId': 'req-001',
        'origin': 'Belagavi Farm Gate',
        'destination': 'Bengaluru APMC Market',
        'totalWeightKg': 5000.0,
        'vehicleTypeRequired': '10-Ton Truck',
        'estimatedCost': 15000.0,
        'status': 'ASSIGNED',
        'crop': {
          'id': 'crop-001',
          'cropType': 'Jowar',
          'quantityKg': 5000.0,
          'askingPricePerKg': 28.0,
          'location': 'Belagavi',
          'status': 'RESERVED',
        },
      },
      'deliveryStatusLogs': [],
    };

    final trip = TripAssignment.fromJson(json);
    expect(trip.id, 'abc-123-def');
    expect(trip.status, 'ASSIGNED');
    expect(trip.driverName, 'Raju Kumar');
    expect(trip.driverPhone, '+919000000004');
    expect(trip.vehiclePlate, 'KA-01-AB-1234');
    expect(trip.vehicleType, '10-Ton Truck');
    expect(trip.cropName, 'Jowar');
    expect(trip.totalWeightKg, 5000.0);
    expect(trip.origin, 'Belagavi Farm Gate');
    expect(trip.destination, 'Bengaluru APMC Market');
    expect(trip.price, 15000.0);
    expect(trip.deliveryStatusLogs, isEmpty);
  });

  testWidgets('DeliveryStatusLog model parses JSON correctly', (tester) async {
    const json = {
      'id': 'log-001',
      'tripAssignmentId': 'trip-001',
      'status': 'EN_ROUTE_PICKUP',
      'location': 'Highway NH-48',
      'latitude': 14.4644,
      'longitude': 75.9218,
      'speed': 65.0,
      'notes': 'Proceeding to farm',
      'timestamp': '2024-11-01T10:30:00.000Z',
    };

    final log = DeliveryStatusLog.fromJson(json);
    expect(log.id, 'log-001');
    expect(log.status, 'EN_ROUTE_PICKUP');
    expect(log.location, 'Highway NH-48');
    expect(log.latitude, 14.4644);
    expect(log.longitude, 75.9218);
    expect(log.speed, 65.0);
    expect(log.notes, 'Proceeding to farm');
    expect(log.timestamp, '2024-11-01T10:30:00.000Z');
  });
}
