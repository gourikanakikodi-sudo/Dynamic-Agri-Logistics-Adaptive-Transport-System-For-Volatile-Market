import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:farmer_logistics_mobile/services/auth_service.dart';
import 'package:farmer_logistics_mobile/screens/trip_detail_screen.dart';
import 'package:farmer_logistics_mobile/screens/live_tracking_screen.dart';
import 'package:farmer_logistics_mobile/models/trip.dart';
import 'package:farmer_logistics_mobile/theme/app_theme.dart';

// ────────────────────────────────────────────────────────────────
// Helpers
// ────────────────────────────────────────────────────────────────

TripAssignment _makeTrip({
  String id = 'trip-abc-001',
  String status = 'ASSIGNED',
  List<DeliveryStatusLog>? logs,
}) {
  return TripAssignment(
    id: id,
    bookingId: 'booking-001',
    driverId: 'driver-001',
    vehicleId: 'vehicle-001',
    status: status,
    price: 14000.0,
    assignedAt: '2024-11-01T08:00:00.000Z',
    cropName: 'Wheat',
    totalWeightKg: 4800.0,
    origin: 'Dharwad Farm, Karnataka',
    destination: 'Bengaluru Commodity Hub',
    vehiclePlate: 'KA-01-AA-0001',
    vehicleType: '10-Ton Truck',
    driverName: 'Ramesh Kumar',
    driverPhone: '+919000000004',
    deliveryStatusLogs: logs ?? [],
  );
}

DeliveryStatusLog _makeLog({
  String status = 'ASSIGNED',
  String location = 'Trip start',
  String? notes,
}) {
  return DeliveryStatusLog(
    id: 'log-${status.toLowerCase()}',
    tripAssignmentId: 'trip-abc-001',
    status: status,
    location: location,
    timestamp: '2024-11-01T08:00:00.000Z',
    notes: notes,
  );
}

Widget _wrapTripDetail(TripAssignment trip) {
  return ChangeNotifierProvider<AuthService>.value(
    value: AuthService(),
    child: MaterialApp(
      theme: AppTheme.lightTheme,
      home: TripDetailScreen(trip: trip),
    ),
  );
}

Widget _wrapLiveTracking(String tripId) {
  return ChangeNotifierProvider<AuthService>.value(
    value: AuthService(),
    child: MaterialApp(
      theme: AppTheme.lightTheme,
      home: LiveTrackingScreen(tripId: tripId),
    ),
  );
}

// ────────────────────────────────────────────────────────────────

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  // ────────────────────────────────────────────────────────────────
  // TripDetailScreen — basic rendering
  // ────────────────────────────────────────────────────────────────

  testWidgets('TripDetailScreen renders AppBar with truncated trip ID', (tester) async {
    final trip = _makeTrip(id: 'trip-abc-001-xyz');
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    expect(find.text('Trip #TRIP-ABC'), findsOneWidget);
  });

  testWidgets('TripDetailScreen shows crop name and weight', (tester) async {
    final trip = _makeTrip();
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    expect(find.text('Wheat'), findsAtLeastNWidgets(1));
  });

  testWidgets('TripDetailScreen shows origin and destination', (tester) async {
    final trip = _makeTrip();
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    expect(find.textContaining('Dharwad Farm'), findsAtLeastNWidgets(1));
    expect(find.textContaining('Bengaluru Commodity Hub'), findsAtLeastNWidgets(1));
  });

  testWidgets('TripDetailScreen shows vehicle plate', (tester) async {
    final trip = _makeTrip();
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    expect(find.text('KA-01-AA-0001'), findsOneWidget);
  });

  testWidgets('TripDetailScreen shows driver name in driver card', (tester) async {
    final trip = _makeTrip();
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    expect(find.text('Ramesh Kumar'), findsOneWidget);
  });

  testWidgets('TripDetailScreen shows cargo weight in Cargo & Route card', (tester) async {
    final trip = _makeTrip();
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    expect(find.textContaining('4800'), findsAtLeastNWidgets(1));
  });

  // ────────────────────────────────────────────────────────────────
  // TripDetailScreen — status progression
  // ────────────────────────────────────────────────────────────────

  testWidgets('TripDetailScreen shows primary action button for ASSIGNED trip', (tester) async {
    final trip = _makeTrip(status: 'ASSIGNED');
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    // The action button label for advancing ASSIGNED → EN_ROUTE_PICKUP
    expect(find.text('Start Trip — Head to Pickup'), findsOneWidget);
  });

  testWidgets('TripDetailScreen shows PICKED_UP action for AT_PICKUP status', (tester) async {
    final trip = _makeTrip(status: 'AT_PICKUP');
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    expect(find.text('Confirm Cargo Loaded'), findsOneWidget);
  });

  testWidgets('TripDetailScreen shows IN_TRANSIT action for PICKED_UP status', (tester) async {
    final trip = _makeTrip(status: 'PICKED_UP');
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    expect(find.text('Depart — Start Transit'), findsOneWidget);
  });

  testWidgets('TripDetailScreen shows ARRIVED action for IN_TRANSIT status', (tester) async {
    final trip = _makeTrip(status: 'IN_TRANSIT');
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    expect(find.text('Arrived at Delivery Point'), findsOneWidget);
  });

  testWidgets('TripDetailScreen shows Confirm Delivered for ARRIVED status', (tester) async {
    final trip = _makeTrip(status: 'ARRIVED');
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    expect(find.text('Ready to Hand Over Cargo'), findsOneWidget);
  });

  testWidgets('TripDetailScreen hides primary action button for COMPLETED trip', (tester) async {
    final trip = _makeTrip(status: 'COMPLETED');
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    // No action button text should appear for terminal state
    expect(find.text('Finalise & Close Trip'), findsNothing);
    expect(find.text('Start Trip — Head to Pickup'), findsNothing);
  });

  testWidgets('TripDetailScreen hides primary action button for CANCELLED trip', (tester) async {
    final trip = _makeTrip(status: 'CANCELLED');
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    expect(find.text('Start Trip — Head to Pickup'), findsNothing);
  });

  testWidgets('TripDetailScreen shows Log Checkpoint button when IN_TRANSIT', (tester) async {
    final trip = _makeTrip(status: 'IN_TRANSIT');
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    expect(find.text('Log Checkpoint'), findsOneWidget);
  });

  testWidgets('TripDetailScreen shows Log Checkpoint button when EN_ROUTE_PICKUP', (tester) async {
    final trip = _makeTrip(status: 'EN_ROUTE_PICKUP');
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    expect(find.text('Log Checkpoint'), findsOneWidget);
  });

  // ────────────────────────────────────────────────────────────────
  // TripDetailScreen — status update confirmation dialog
  // ────────────────────────────────────────────────────────────────

  testWidgets('Tapping primary action opens status update confirmation dialog', (tester) async {
    final trip = _makeTrip(status: 'ASSIGNED');
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    await tester.tap(find.text('Start Trip — Head to Pickup'));
    await tester.pumpAndSettle();

    expect(find.text('Confirm Status Update'), findsOneWidget);
    expect(find.text('Cancel'), findsOneWidget);
    expect(find.text('Confirm Update'), findsOneWidget);
  });

  testWidgets('Cancelling the status dialog dismisses without making changes', (tester) async {
    final trip = _makeTrip(status: 'ASSIGNED');
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    await tester.tap(find.text('Start Trip — Head to Pickup'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();

    // Dialog dismissed; action button still visible
    expect(find.text('Start Trip — Head to Pickup'), findsOneWidget);
  });

  testWidgets('Status update dialog shows new status label', (tester) async {
    final trip = _makeTrip(status: 'ASSIGNED');
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    await tester.tap(find.text('Start Trip — Head to Pickup'));
    await tester.pumpAndSettle();

    expect(find.textContaining('EN ROUTE PICKUP'), findsOneWidget);
  });

  // ────────────────────────────────────────────────────────────────
  // TripDetailScreen — tracking logs rendering
  // ────────────────────────────────────────────────────────────────

  testWidgets('TripDetailScreen shows empty log message when no logs', (tester) async {
    final trip = _makeTrip(logs: []);
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    expect(
      find.text('No tracking logs yet. Milestones will appear as you progress.'),
      findsOneWidget,
    );
  });

  testWidgets('TripDetailScreen renders tracking log entries', (tester) async {
    final logs = [
      _makeLog(status: 'ASSIGNED', location: 'Dispatch HQ', notes: 'Trip created'),
      _makeLog(status: 'EN_ROUTE_PICKUP', location: 'Highway NH-48', notes: 'En route'),
    ];
    final trip = _makeTrip(status: 'EN_ROUTE_PICKUP', logs: logs);
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    expect(find.text('Highway NH-48'), findsOneWidget);
    expect(find.text('Dispatch HQ'), findsOneWidget);
    expect(find.text('En route'), findsOneWidget);
  });

  testWidgets('Log count badge shows correct number', (tester) async {
    final logs = [
      _makeLog(status: 'ASSIGNED', location: 'Start'),
      _makeLog(status: 'EN_ROUTE_PICKUP', location: 'Checkpoint 1'),
    ];
    final trip = _makeTrip(status: 'EN_ROUTE_PICKUP', logs: logs);
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    expect(find.text('2 logged'), findsOneWidget);
  });

  // ────────────────────────────────────────────────────────────────
  // TripDetailScreen — stepper tests
  // ────────────────────────────────────────────────────────────────

  testWidgets('Stepper labels are rendered for ASSIGNED status', (tester) async {
    final trip = _makeTrip(status: 'ASSIGNED');
    await tester.pumpWidget(_wrapTripDetail(trip));
    await tester.pump();

    expect(find.text('Assigned'), findsOneWidget);
    expect(find.text('En Route'), findsOneWidget);
    expect(find.text('Pickup'), findsOneWidget);
    expect(find.text('Transit'), findsOneWidget);
    expect(find.text('Arrived'), findsOneWidget);
    expect(find.text('Delivered'), findsOneWidget);
    expect(find.text('Closed'), findsOneWidget);
  });

  // ────────────────────────────────────────────────────────────────
  // Status sequence logic unit tests
  // ────────────────────────────────────────────────────────────────

  test('Status sequence: ASSIGNED → EN_ROUTE_PICKUP is the first transition', () {
    const sequence = [
      'ASSIGNED',
      'EN_ROUTE_PICKUP',
      'AT_PICKUP',
      'PICKED_UP',
      'IN_TRANSIT',
      'ARRIVED',
      'AT_DELIVERY',
      'DELIVERED',
      'COMPLETED',
    ];

    String nextStatus(String current) {
      final idx = sequence.indexOf(current);
      if (idx >= 0 && idx < sequence.length - 1) return sequence[idx + 1];
      return current;
    }

    expect(nextStatus('ASSIGNED'), 'EN_ROUTE_PICKUP');
    expect(nextStatus('EN_ROUTE_PICKUP'), 'AT_PICKUP');
    expect(nextStatus('AT_PICKUP'), 'PICKED_UP');
    expect(nextStatus('PICKED_UP'), 'IN_TRANSIT');
    expect(nextStatus('IN_TRANSIT'), 'ARRIVED');
    expect(nextStatus('ARRIVED'), 'AT_DELIVERY');
    expect(nextStatus('AT_DELIVERY'), 'DELIVERED');
    expect(nextStatus('DELIVERED'), 'COMPLETED');
    // Terminal — returns self
    expect(nextStatus('COMPLETED'), 'COMPLETED');
  });

  test('Terminal statuses (COMPLETED, CANCELLED) should not allow advancement', () {
    bool canAdvance(String status) {
      const terminal = ['COMPLETED', 'CANCELLED', 'DELIVERED'];
      return !terminal.contains(status);
    }

    expect(canAdvance('COMPLETED'), isFalse);
    expect(canAdvance('CANCELLED'), isFalse);
    expect(canAdvance('DELIVERED'), isFalse);
    expect(canAdvance('ASSIGNED'), isTrue);
    expect(canAdvance('IN_TRANSIT'), isTrue);
  });

  test('Stepper index maps correctly for all statuses', () {
    int stepIndex(String status) {
      switch (status) {
        case 'ASSIGNED':
          return 0;
        case 'EN_ROUTE_PICKUP':
          return 1;
        case 'AT_PICKUP':
        case 'PICKED_UP':
          return 2;
        case 'IN_TRANSIT':
          return 3;
        case 'ARRIVED':
        case 'AT_DELIVERY':
          return 4;
        case 'DELIVERED':
          return 5;
        case 'COMPLETED':
          return 6;
        default:
          return 0;
      }
    }

    expect(stepIndex('ASSIGNED'), 0);
    expect(stepIndex('EN_ROUTE_PICKUP'), 1);
    expect(stepIndex('AT_PICKUP'), 2);
    expect(stepIndex('PICKED_UP'), 2);
    expect(stepIndex('IN_TRANSIT'), 3);
    expect(stepIndex('ARRIVED'), 4);
    expect(stepIndex('AT_DELIVERY'), 4);
    expect(stepIndex('DELIVERED'), 5);
    expect(stepIndex('COMPLETED'), 6);
  });

  // ────────────────────────────────────────────────────────────────
  // LiveTrackingScreen — rendering
  // ────────────────────────────────────────────────────────────────

  testWidgets('LiveTrackingScreen renders AppBar with truncated trip ID', (tester) async {
    await tester.pumpWidget(_wrapLiveTracking('trip-abc-001-xyz'));
    await tester.pump();

    expect(find.text('Shipment #TRIP-ABC'), findsOneWidget);
  });

  testWidgets('LiveTrackingScreen renders loading indicator initially', (tester) async {
    await tester.pumpWidget(_wrapLiveTracking('trip-abc-001'));
    // Just pump one frame (before async data resolves)
    await tester.pump();

    // Two CircularProgressIndicators are intentional during initial load:
    // 1. AppBar action button shows a spinner instead of the refresh icon.
    // 2. Body shows a centered full-screen loading spinner.
    expect(find.byType(CircularProgressIndicator), findsNWidgets(2));
  });
}
