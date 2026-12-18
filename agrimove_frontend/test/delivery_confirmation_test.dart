import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:farmer_logistics_mobile/services/auth_service.dart';
import 'package:farmer_logistics_mobile/screens/delivery_confirmation_modal.dart';
import 'package:farmer_logistics_mobile/theme/app_theme.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  final dummyDelivery = {
    'id': 'trip-test-001',
    'tripId': 'trip-test-001',
    'cropName': 'Organic Beans Grade A',
    'driverName': 'Suresh Kumar',
    'vehiclePlate': 'KA 22 F 1234',
    'totalWeightKg': 2500.0,
    'origin': 'Harugeri, Belagavi',
    'destination': 'Bengaluru Central APMC',
  };

  Widget createConfirmationDialogApp() {
    final authService = AuthService();
    return ChangeNotifierProvider<AuthService>.value(
      value: authService,
      child: MaterialApp(
        theme: AppTheme.lightTheme,
        home: Scaffold(
          body: Center(
            child: DeliveryConfirmationModal(
              delivery: dummyDelivery,
              onConfirmed: () {},
            ),
          ),
        ),
      ),
    );
  }

  testWidgets('DeliveryConfirmationModal renders consignment details and condition ratings', (tester) async {
    tester.view.physicalSize = const Size(1200, 1000);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    await tester.pumpWidget(createConfirmationDialogApp());
    await tester.pumpAndSettle();

    // Verify Title
    expect(find.text('Confirm Consignment Receipt'), findsOneWidget);

    // Verify Crop details
    expect(find.textContaining('Organic Beans Grade A'), findsOneWidget);
    expect(find.textContaining('2500 kg'), findsWidgets);

    // Verify Driver & Vehicle
    expect(find.textContaining('Suresh Kumar'), findsOneWidget);
    expect(find.textContaining('KA 22 F 1234'), findsOneWidget);

    // Verify 4 Condition Rating Chips
    expect(find.text('EXCELLENT'), findsOneWidget);
    expect(find.text('GOOD'), findsOneWidget);
    expect(find.text('ACCEPTABLE'), findsOneWidget);
    expect(find.text('DAMAGED'), findsOneWidget);

    // Verify Received Quantity field
    expect(find.textContaining('Actual Net Weight Received'), findsOneWidget);

    // Verify Confirm Button
    expect(find.text('Confirm Delivery Receipt'), findsOneWidget);
  });

  testWidgets('DeliveryConfirmationModal validates quantity input field', (tester) async {
    tester.view.physicalSize = const Size(1200, 1000);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(() {
      tester.view.resetPhysicalSize();
      tester.view.resetDevicePixelRatio();
    });

    await tester.pumpWidget(createConfirmationDialogApp());
    await tester.pumpAndSettle();

    // Clear quantity field
    final quantityField = find.byType(TextFormField).first;
    await tester.enterText(quantityField, '');
    await tester.pumpAndSettle();

    // Tap confirm button
    await tester.tap(find.text('Confirm Delivery Receipt'));
    await tester.pumpAndSettle();

    // Verify error validation message is shown
    expect(find.text('Enter received weight'), findsOneWidget);
  });
}
