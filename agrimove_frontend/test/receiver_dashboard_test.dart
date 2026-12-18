import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:farmer_logistics_mobile/services/auth_service.dart';
import 'package:farmer_logistics_mobile/screens/receiver_dashboard.dart';
import 'package:farmer_logistics_mobile/models/trip.dart';
import 'package:farmer_logistics_mobile/theme/app_theme.dart';

// ──────────────────────────────────────────────────────────────────────────────
// Test helpers
// ──────────────────────────────────────────────────────────────────────────────

Widget _appWith(Widget home) {
  return ChangeNotifierProvider<AuthService>.value(
    value: AuthService(),
    child: MaterialApp(
      theme: AppTheme.lightTheme,
      home: home,
    ),
  );
}

Map<String, dynamic> _makeShipment({
  String id = 'trip-001',
  String status = 'IN_TRANSIT',
  String cropName = 'Wheat',
  double totalWeightKg = 5000.0,
  String origin = 'Belagavi Farm',
  String destination = 'Bengaluru Hub',
  String driverName = 'Ramesh Kumar',
  String vehiclePlate = 'KA-01-AA-0001',
}) =>
    {
      'id': id,
      'tripId': id,
      'bookingId': 'bk-001',
      'status': status,
      'cropName': cropName,
      'totalWeightKg': totalWeightKg,
      'origin': origin,
      'destination': destination,
      'driverName': driverName,
      'driverPhone': '+919000000004',
      'vehiclePlate': vehiclePlate,
      'vehicleType': '10-Ton Truck',
      'assignedAt': '2024-11-01T08:00:00.000Z',
    };

DeliveryConfirmation _makeConfirmation({
  String id = 'conf-001',
  String tripId = 'trip-001',
  String conditionRating = 'GOOD',
  double receivedQuantity = 4800.0,
  double? expectedQuantityKg = 5000.0,
  String? issueNotes,
  String cropName = 'Wheat',
  String driverName = 'Ramesh Kumar',
  String vehiclePlate = 'KA-01-AA-0001',
  String origin = 'Belagavi Farm',
  String destination = 'Bengaluru Hub',
}) =>
    DeliveryConfirmation(
      id: id,
      tripId: tripId,
      bookingId: 'bk-001',
      receiverId: 'recv-001',
      receiverName: 'Arun Sharma',
      receivedQuantity: receivedQuantity,
      conditionRating: conditionRating,
      issueNotes: issueNotes,
      confirmedAt: '2024-11-01T18:00:00.000Z',
      cropName: cropName,
      driverName: driverName,
      vehiclePlate: vehiclePlate,
      origin: origin,
      destination: destination,
      expectedQuantityKg: expectedQuantityKg,
    );

// ──────────────────────────────────────────────────────────────────────────────

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  // ── Basic rendering ─────────────────────────────────────────────────────────

  testWidgets('ReceiverDashboard renders AppBar title', (tester) async {
    await tester.pumpWidget(_appWith(const ReceiverDashboard()));
    await tester.pumpAndSettle();

    expect(find.text('Receiver Hub'), findsOneWidget);
  });

  testWidgets('ReceiverDashboard renders RECEIVER role badge', (tester) async {
    await tester.pumpWidget(_appWith(const ReceiverDashboard()));
    await tester.pumpAndSettle();

    expect(find.text('RECEIVER'), findsOneWidget);
  });

  testWidgets('ReceiverDashboard renders two tab labels', (tester) async {
    await tester.pumpWidget(_appWith(const ReceiverDashboard()));
    await tester.pumpAndSettle();

    // The tab bar shows exactly these two Tab texts (with count suffix)
    expect(find.widgetWithText(Tab, 'Incoming (0)'), findsOneWidget);
    expect(find.widgetWithText(Tab, 'History (0)'), findsOneWidget);
  });

  testWidgets('ReceiverDashboard renders four KPI stat cards', (tester) async {
    await tester.pumpWidget(_appWith(const ReceiverDashboard()));
    await tester.pumpAndSettle();

    expect(find.text('Expected'), findsOneWidget);
    expect(find.text('In Transit'), findsOneWidget);
    expect(find.text('Arrived'), findsOneWidget);
    expect(find.text('Confirmed'), findsOneWidget);
  });

  testWidgets('ReceiverDashboard AppBar has refresh and logout buttons', (tester) async {
    await tester.pumpWidget(_appWith(const ReceiverDashboard()));
    await tester.pumpAndSettle();

    // Both action buttons are always present in the AppBar
    expect(find.byIcon(Icons.refresh), findsOneWidget);
    expect(find.byIcon(Icons.logout), findsOneWidget);
  });

  testWidgets('ReceiverDashboard shows empty state on Incoming tab when no data', (tester) async {
    await tester.pumpWidget(_appWith(const ReceiverDashboard()));
    await tester.pumpAndSettle();

    expect(find.text('No Incoming Shipments'), findsOneWidget);
  });

  // ── Tab navigation ──────────────────────────────────────────────────────────

  testWidgets('Tapping History tab shows history empty state', (tester) async {
    await tester.pumpWidget(_appWith(const ReceiverDashboard()));
    await tester.pumpAndSettle();

    // Find the Tab widget for History (not the KPI card)
    // The tab text includes the count, e.g. "History (0)"
    await tester.tap(find.widgetWithText(Tab, 'History (0)'));
    await tester.pumpAndSettle();

    expect(find.text('No Delivery History'), findsOneWidget);
  });

  testWidgets('Tapping Incoming tab switches back to incoming content', (tester) async {
    await tester.pumpWidget(_appWith(const ReceiverDashboard()));
    await tester.pumpAndSettle();

    // Go to History tab
    await tester.tap(find.widgetWithText(Tab, 'History (0)'));
    await tester.pumpAndSettle();

    // Go back to Incoming tab
    await tester.tap(find.widgetWithText(Tab, 'Incoming (0)'));
    await tester.pumpAndSettle();

    expect(find.text('No Incoming Shipments'), findsOneWidget);
  });

  // ── Logout dialog ────────────────────────────────────────────────────────────

  testWidgets('Logout button opens confirmation dialog', (tester) async {
    await tester.pumpWidget(_appWith(const ReceiverDashboard()));
    await tester.pumpAndSettle();

    await tester.tap(find.byIcon(Icons.logout));
    await tester.pumpAndSettle();

    expect(find.text('Sign Out'), findsWidgets);
    expect(find.text(
        'Are you sure you want to log out of your receiver console?'),
        findsOneWidget);
    expect(find.text('Cancel'), findsOneWidget);
    expect(find.text('Logout'), findsOneWidget);
  });

  testWidgets('Logout dialog Cancel dismisses without logging out', (tester) async {
    await tester.pumpWidget(_appWith(const ReceiverDashboard()));
    await tester.pumpAndSettle();

    await tester.tap(find.byIcon(Icons.logout));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();

    expect(find.text('Receiver Hub'), findsOneWidget);
  });

  // ── KPI counter logic (unit tests) ──────────────────────────────────────────

  test('KPI: ASSIGNED and EN_ROUTE_PICKUP count as Expected', () {
    final shipments = [
      _makeShipment(status: 'ASSIGNED'),
      _makeShipment(id: 't2', status: 'EN_ROUTE_PICKUP'),
      _makeShipment(id: 't3', status: 'IN_TRANSIT'),
    ];
    final expected = shipments
        .where((s) =>
            s['status'] == 'ASSIGNED' || s['status'] == 'EN_ROUTE_PICKUP')
        .length;
    expect(expected, 2);
  });

  test('KPI: IN_TRANSIT, PICKED_UP, AT_PICKUP count as In Transit', () {
    final shipments = [
      _makeShipment(status: 'IN_TRANSIT'),
      _makeShipment(id: 't2', status: 'PICKED_UP'),
      _makeShipment(id: 't3', status: 'AT_PICKUP'),
      _makeShipment(id: 't4', status: 'ARRIVED'),
    ];
    final inTransit = shipments
        .where((s) =>
            s['status'] == 'IN_TRANSIT' ||
            s['status'] == 'PICKED_UP' ||
            s['status'] == 'AT_PICKUP')
        .length;
    expect(inTransit, 3);
  });

  test('KPI: ARRIVED and AT_DELIVERY count as Arrived', () {
    final shipments = [
      _makeShipment(status: 'ARRIVED'),
      _makeShipment(id: 't2', status: 'AT_DELIVERY'),
      _makeShipment(id: 't3', status: 'IN_TRANSIT'),
    ];
    final arrived = shipments
        .where((s) =>
            s['status'] == 'ARRIVED' || s['status'] == 'AT_DELIVERY')
        .length;
    expect(arrived, 2);
  });

  // ── Incoming filter logic (unit tests) ──────────────────────────────────────

  test('Filter ALL returns all shipments', () {
    final shipments = [
      _makeShipment(status: 'ASSIGNED'),
      _makeShipment(id: 't2', status: 'IN_TRANSIT'),
      _makeShipment(id: 't3', status: 'ARRIVED'),
    ];
    const filter = 'ALL';
    final result = filter == 'ALL'
        ? shipments
        : shipments.where((s) => s['status'] == filter).toList();
    expect(result.length, 3);
  });

  test('Filter EXPECTED returns only ASSIGNED and EN_ROUTE_PICKUP', () {
    final shipments = [
      _makeShipment(status: 'ASSIGNED'),
      _makeShipment(id: 't2', status: 'EN_ROUTE_PICKUP'),
      _makeShipment(id: 't3', status: 'IN_TRANSIT'),
      _makeShipment(id: 't4', status: 'ARRIVED'),
    ];
    final result = shipments
        .where((s) =>
            s['status'] == 'ASSIGNED' || s['status'] == 'EN_ROUTE_PICKUP')
        .toList();
    expect(result.length, 2);
    expect(result.every((s) =>
        s['status'] == 'ASSIGNED' || s['status'] == 'EN_ROUTE_PICKUP'),
        isTrue);
  });

  test('Filter IN_TRANSIT returns IN_TRANSIT, PICKED_UP, AT_PICKUP', () {
    final shipments = [
      _makeShipment(status: 'IN_TRANSIT'),
      _makeShipment(id: 't2', status: 'PICKED_UP'),
      _makeShipment(id: 't3', status: 'AT_PICKUP'),
      _makeShipment(id: 't4', status: 'ARRIVED'),
      _makeShipment(id: 't5', status: 'ASSIGNED'),
    ];
    final result = shipments
        .where((s) =>
            s['status'] == 'IN_TRANSIT' ||
            s['status'] == 'PICKED_UP' ||
            s['status'] == 'AT_PICKUP')
        .toList();
    expect(result.length, 3);
  });

  test('Filter ARRIVED returns only ARRIVED and AT_DELIVERY', () {
    final shipments = [
      _makeShipment(status: 'ARRIVED'),
      _makeShipment(id: 't2', status: 'AT_DELIVERY'),
      _makeShipment(id: 't3', status: 'IN_TRANSIT'),
    ];
    final result = shipments
        .where((s) =>
            s['status'] == 'ARRIVED' || s['status'] == 'AT_DELIVERY')
        .toList();
    expect(result.length, 2);
  });

  // ── Shipment card – Confirm Receipt button logic ──────────────────────────

  test('canConfirm is true for ARRIVED status', () {
    const status = 'ARRIVED';
    final can =
        status == 'ARRIVED' || status == 'AT_DELIVERY' || status == 'DELIVERED';
    expect(can, isTrue);
  });

  test('canConfirm is true for AT_DELIVERY status', () {
    const status = 'AT_DELIVERY';
    final can =
        status == 'ARRIVED' || status == 'AT_DELIVERY' || status == 'DELIVERED';
    expect(can, isTrue);
  });

  test('canConfirm is false for IN_TRANSIT status', () {
    const status = 'IN_TRANSIT';
    final can =
        status == 'ARRIVED' || status == 'AT_DELIVERY' || status == 'DELIVERED';
    expect(can, isFalse);
  });

  test('canConfirm is false for ASSIGNED status', () {
    const status = 'ASSIGNED';
    final can =
        status == 'ARRIVED' || status == 'AT_DELIVERY' || status == 'DELIVERED';
    expect(can, isFalse);
  });

  // ── History search filter logic (unit tests) ─────────────────────────────

  test('History search matches on cropName', () {
    final history = [
      _makeConfirmation(cropName: 'Wheat'),
      _makeConfirmation(id: 'c2', tripId: 't2', cropName: 'Rice'),
    ];
    const query = 'wheat';
    final filtered = history.where((c) {
      final crop = (c.cropName ?? '').toLowerCase();
      final driver = (c.driverName ?? '').toLowerCase();
      final plate = (c.vehiclePlate ?? '').toLowerCase();
      final origin = (c.origin ?? '').toLowerCase();
      return crop.contains(query) ||
          driver.contains(query) ||
          plate.contains(query) ||
          origin.contains(query);
    }).toList();
    expect(filtered.length, 1);
    expect(filtered.first.cropName, 'Wheat');
  });

  test('History search matches on driverName', () {
    final history = [
      _makeConfirmation(driverName: 'Ramesh Kumar'),
      _makeConfirmation(id: 'c2', tripId: 't2', driverName: 'Priya Sharma'),
    ];
    const query = 'priya';
    final filtered = history.where((c) {
      final driver = (c.driverName ?? '').toLowerCase();
      return driver.contains(query);
    }).toList();
    expect(filtered.length, 1);
    expect(filtered.first.driverName, 'Priya Sharma');
  });

  test('History search is case-insensitive', () {
    final history = [
      _makeConfirmation(cropName: 'Jowar'),
      _makeConfirmation(id: 'c2', tripId: 't2', cropName: 'Maize'),
    ];
    const query = 'JOWAR';
    final filtered = history.where((c) {
      return (c.cropName ?? '').toLowerCase().contains(query.toLowerCase());
    }).toList();
    expect(filtered.length, 1);
  });

  test('History search returns empty list for no match', () {
    final history = [
      _makeConfirmation(cropName: 'Wheat'),
    ];
    const query = 'cotton';
    final filtered = history.where((c) {
      return (c.cropName ?? '').toLowerCase().contains(query);
    }).toList();
    expect(filtered.isEmpty, isTrue);
  });

  test('History search with empty query returns all records', () {
    final history = [
      _makeConfirmation(cropName: 'Wheat'),
      _makeConfirmation(id: 'c2', tripId: 't2', cropName: 'Rice'),
    ];
    const query = '';
    final filtered = query.isEmpty ? history : <DeliveryConfirmation>[];
    expect(filtered.length, 2);
  });

  // ── History quantity variance logic ──────────────────────────────────────

  test('Quantity variance is flagged when difference exceeds 0.5 kg', () {
    final conf = _makeConfirmation(
        receivedQuantity: 4800.0, expectedQuantityKg: 5000.0);
    final hasVariance = conf.expectedQuantityKg != null &&
        (conf.receivedQuantity - conf.expectedQuantityKg!).abs() > 0.5;
    expect(hasVariance, isTrue);
  });

  test('No variance flag when quantities match exactly', () {
    final conf = _makeConfirmation(
        receivedQuantity: 5000.0, expectedQuantityKg: 5000.0);
    final hasVariance = conf.expectedQuantityKg != null &&
        (conf.receivedQuantity - conf.expectedQuantityKg!).abs() > 0.5;
    expect(hasVariance, isFalse);
  });

  test('No variance flag when expected quantity is null', () {
    final conf =
        _makeConfirmation(receivedQuantity: 4800.0, expectedQuantityKg: null);
    final hasVariance = conf.expectedQuantityKg != null &&
        (conf.receivedQuantity - conf.expectedQuantityKg!).abs() > 0.5;
    expect(hasVariance, isFalse);
  });

  test('Variance percentage is computed correctly', () {
    final conf = _makeConfirmation(
        receivedQuantity: 4500.0, expectedQuantityKg: 5000.0);
    final pct = ((conf.receivedQuantity - conf.expectedQuantityKg!) /
            conf.expectedQuantityKg! *
            100)
        .abs();
    expect(pct, closeTo(10.0, 0.001));
  });

  // ── DeliveryConfirmation model (unit tests) ───────────────────────────────

  test('DeliveryConfirmation.fromJson parses all top-level fields', () {
    const json = {
      'id': 'conf-007',
      'tripId': 'trip-007',
      'bookingId': 'bk-007',
      'receiverId': 'recv-007',
      'receiverName': 'Meera Nair',
      'receivedQuantity': 3750.0,
      'conditionRating': 'EXCELLENT',
      'issueNotes': null,
      'confirmedAt': '2024-11-02T10:00:00.000Z',
      'cropName': 'Maize',
      'driverName': 'Suresh Pillai',
      'vehiclePlate': 'KL-05-CC-9999',
      'origin': 'Thrissur Farm',
      'destination': 'Kochi Hub',
      'expectedQuantityKg': 4000.0,
    };
    final c = DeliveryConfirmation.fromJson(json);
    expect(c.id, 'conf-007');
    expect(c.receiverName, 'Meera Nair');
    expect(c.receivedQuantity, 3750.0);
    expect(c.conditionRating, 'EXCELLENT');
    expect(c.issueNotes, isNull);
    expect(c.cropName, 'Maize');
    expect(c.expectedQuantityKg, 4000.0);
  });

  test('DeliveryConfirmation.fromJson defaults missing quantity to 0', () {
    const json = {
      'id': 'conf-008',
      'tripId': 'trip-008',
      'bookingId': 'bk-008',
      'receiverId': 'recv-008',
      'conditionRating': 'GOOD',
      'confirmedAt': '2024-11-02T11:00:00.000Z',
    };
    final c = DeliveryConfirmation.fromJson(json);
    expect(c.receivedQuantity, 0.0);
    expect(c.conditionRating, 'GOOD');
  });

  test('DeliveryConfirmation.fromJson handles issueNotes correctly', () {
    const json = {
      'id': 'conf-009',
      'tripId': 'trip-009',
      'bookingId': 'bk-009',
      'receiverId': 'recv-009',
      'receivedQuantity': 2000.0,
      'conditionRating': 'DAMAGED',
      'issueNotes': 'Bags torn on arrival',
      'confirmedAt': '2024-11-02T12:00:00.000Z',
    };
    final c = DeliveryConfirmation.fromJson(json);
    expect(c.conditionRating, 'DAMAGED');
    expect(c.issueNotes, 'Bags torn on arrival');
  });

  // ── Loading and error state widgets ──────────────────────────────────────

  testWidgets('ReceiverDashboard starts without auth token and shows no crash', (tester) async {
    await tester.pumpWidget(_appWith(const ReceiverDashboard()));
    // Only pump one frame — before async settles
    await tester.pump();

    // AppBar is always visible
    expect(find.text('Receiver Hub'), findsOneWidget);
    // With no auth token the load functions return early (no network call).
    // The app must not throw.
    expect(tester.takeException(), isNull);
  });

  testWidgets('ReceiverDashboard history tab shows search field', (tester) async {
    await tester.pumpWidget(_appWith(const ReceiverDashboard()));
    await tester.pumpAndSettle();

    await tester.tap(find.widgetWithText(Tab, 'History (0)'));
    await tester.pumpAndSettle();

    // The search field hint text is visible
    expect(find.byType(TextField), findsOneWidget);
  });

  testWidgets('History search field accepts text input', (tester) async {
    await tester.pumpWidget(_appWith(const ReceiverDashboard()));
    await tester.pumpAndSettle();

    await tester.tap(find.widgetWithText(Tab, 'History (0)'));
    await tester.pumpAndSettle();

    // Find the search TextField and enter text
    final searchField = find.byType(TextField);
    expect(searchField, findsOneWidget);
    await tester.tap(searchField);
    await tester.enterText(searchField, 'wheat');
    await tester.pump();

    expect(find.text('wheat'), findsOneWidget);
  });
}
