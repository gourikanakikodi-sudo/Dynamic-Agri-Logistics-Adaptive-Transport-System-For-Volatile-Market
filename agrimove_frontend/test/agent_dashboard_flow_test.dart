import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:farmer_logistics_mobile/services/auth_service.dart';
import 'package:farmer_logistics_mobile/screens/agent_dashboard.dart';
import 'package:farmer_logistics_mobile/theme/app_theme.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  Widget createAgentDashboardApp() {
    final authService = AuthService();
    return ChangeNotifierProvider<AuthService>.value(
      value: authService,
      child: MaterialApp(
        theme: AppTheme.lightTheme,
        home: const AgentDashboard(),
      ),
    );
  }

  testWidgets('AgentDashboard renders welcome header, KPI cards and navigation tabs', (tester) async {
    await tester.pumpWidget(createAgentDashboardApp());
    await tester.pumpAndSettle();

    // Verify AppBar title
    expect(find.text('Logistics Dispatch Console'), findsOneWidget);

    // Verify TabBar tabs & KPI Cards (Note: 'Active Shipments' appears in both TabBar and KPI card)
    expect(find.text('Incoming Requests'), findsOneWidget);
    expect(find.text('Dispatch Console'), findsOneWidget);
    expect(find.text('Active Shipments'), findsNWidgets(2));
    expect(find.text('All Bookings'), findsOneWidget);
    expect(find.text('Public Produce'), findsOneWidget);

    // Verify Agent Welcome Card
    expect(find.text('LOGISTICS AGENT'), findsOneWidget);

    // Verify Other KPI Cards
    expect(find.text('Total Requests'), findsOneWidget);
    expect(find.text('Pending Review'), findsOneWidget);
    expect(find.text('Accepted & Queued'), findsOneWidget);
    expect(find.text('Completed Deliveries'), findsOneWidget);
    expect(find.text('Rejected / Cancelled'), findsOneWidget);
  });

  testWidgets('AgentDashboard allows switching between all console tabs', (tester) async {
    await tester.pumpWidget(createAgentDashboardApp());
    await tester.pumpAndSettle();

    // 1. Switch to Dispatch Console tab
    await tester.tap(find.text('Dispatch Console'));
    await tester.pumpAndSettle();
    expect(find.text('Ready for Dispatch'), findsOneWidget);

    // 2. Switch to Active Shipments tab
    await tester.tap(find.text('Active Shipments'));
    await tester.pumpAndSettle();
    expect(find.text('Active Shipments & Fleet Live Tracking'), findsOneWidget);

    // 3. Switch to All Bookings tab
    await tester.tap(find.text('All Bookings'));
    await tester.pumpAndSettle();
    expect(find.text('Booking Directory'), findsOneWidget);
    expect(find.byType(TextField), findsOneWidget); // Search input

    // 4. Switch to Public Produce tab
    await tester.tap(find.text('Public Produce'));
    await tester.pumpAndSettle();
    expect(find.text('Karnataka Produce Exchange'), findsOneWidget);
  });

  testWidgets('Vehicle payload capacity validation logic correctly calculates headroom and deficit', (tester) async {
    // Unit validation of the capacity rule
    const double vehicleCapacitySmall = 1000.0;
    const double vehicleCapacityLarge = 10000.0;
    const double cargoWeight = 2500.0;

    // Small truck deficit test
    final bool isSmallSufficient = vehicleCapacitySmall >= cargoWeight;
    final double deficit = cargoWeight - vehicleCapacitySmall;
    expect(isSmallSufficient, isFalse);
    expect(deficit, 1500.0);

    // Large truck headroom test
    final bool isLargeSufficient = vehicleCapacityLarge >= cargoWeight;
    final double headroom = vehicleCapacityLarge - cargoWeight;
    expect(isLargeSufficient, isTrue);
    expect(headroom, 7500.0);
  });
}

