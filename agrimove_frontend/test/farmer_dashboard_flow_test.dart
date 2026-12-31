import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:farmer_logistics_mobile/services/auth_service.dart';
import 'package:farmer_logistics_mobile/screens/farmer_dashboard.dart';
import 'package:farmer_logistics_mobile/theme/app_theme.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  Widget createFarmerDashboardApp() {
    final authService = AuthService();
    return ChangeNotifierProvider<AuthService>.value(
      value: authService,
      child: MaterialApp(
        theme: AppTheme.lightTheme,
        home: const FarmerDashboard(),
      ),
    );
  }

  testWidgets(
      'FarmerDashboard renders welcome header, KPI cards and navigation tabs',
      (tester) async {
    await tester.pumpWidget(createFarmerDashboardApp());
    await tester.pumpAndSettle();

    // Verify AppBar and TabBar
    expect(find.text('Farmer Produce Dashboard'), findsOneWidget);
    expect(find.text('My Produce'), findsOneWidget);
    expect(find.text('Request Freight'), findsOneWidget);
    expect(find.text('Bookings'), findsOneWidget);

    // Verify Welcome Header
    expect(find.text('Verified Producer'), findsOneWidget);

    // Verify KPI metric titles
    expect(find.text('Active Produce Listings'), findsOneWidget);
    expect(find.text('Active Freight Dispatches'), findsOneWidget);
    expect(find.text('Est. Produce Portfolio'), findsOneWidget);
  });

  testWidgets(
      'FarmerDashboard allows switching between Produce, Freight and Bookings tabs',
      (tester) async {
    await tester.pumpWidget(createFarmerDashboardApp());
    await tester.pumpAndSettle();

    // Switch to Request Freight tab
    await tester.tap(find.text('Request Freight'));
    await tester.pumpAndSettle();

    expect(find.text('Produce Freight Dispatch'), findsOneWidget);
    expect(find.text('Dispatch Details'), findsOneWidget);
    expect(find.text('Submit Freight Request'), findsOneWidget);

    // Switch to Bookings tab
    await tester.tap(find.text('Bookings'));
    await tester.pumpAndSettle();

    expect(find.text('Transport Booking History'), findsOneWidget);
  });

  testWidgets('Tapping List New Crop opens produce listing modal dialog',
      (tester) async {
    await tester.pumpWidget(createFarmerDashboardApp());
    await tester.pumpAndSettle();

    // Tap "List Produce" button in header
    final listProduceBtn = find.text('List Produce');
    expect(listProduceBtn, findsOneWidget);
    await tester.tap(listProduceBtn);
    await tester.pumpAndSettle();

    // Verify dialog content
    expect(find.text('List New Crop Produce'), findsOneWidget);
    expect(find.text('Crop from active catalogue *'), findsOneWidget);
    expect(find.text('Total Quantity *'), findsOneWidget);
    expect(find.text('Asking Price (₹/kg) *'), findsOneWidget);
    expect(find.text('Farm Location / Origin *'), findsOneWidget);
    expect(find.text('Publish Produce'), findsOneWidget);

    // Close dialog
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(find.text('List New Crop Produce'), findsNothing);
  });

  testWidgets('Farmer form dropdowns allow selecting every option',
      (tester) async {
    await tester.pumpWidget(createFarmerDashboardApp());
    await tester.pumpAndSettle();

    await tester.tap(find.text('List Produce'));
    await tester.pumpAndSettle();

    for (final unit in ['kg', 'quintal', 'ton']) {
      final unitDropdown = find.byType(DropdownButtonFormField<String>).last;
      await tester.ensureVisible(unitDropdown);
      await tester.tap(unitDropdown);
      await tester.pumpAndSettle();
      await tester.tap(find.text(unit).last);
      await tester.pumpAndSettle();
    }

    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Request Freight'));
    await tester.pumpAndSettle();

    for (final vehicleType in [
      '3-Ton Pickup Truck',
      '10-Ton Refrigerated Truck',
      '15-Ton Flatbed Truck',
      '28-Ton Heavy Hauler',
    ]) {
      final vehicleDropdown = find.byType(DropdownButtonFormField<String>);
      await tester.ensureVisible(vehicleDropdown);
      await tester.tap(vehicleDropdown);
      await tester.pumpAndSettle();
      await tester.tap(find.text(vehicleType).last);
      await tester.pumpAndSettle();
    }
  });
}
