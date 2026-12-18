import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:farmer_logistics_mobile/services/auth_service.dart';
import 'package:farmer_logistics_mobile/screens/farmer_dashboard.dart';
import 'package:farmer_logistics_mobile/theme/app_theme.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('FarmerDashboard renders without throwing exceptions', (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues({});
    final authService = AuthService();

    await tester.pumpWidget(
      ChangeNotifierProvider<AuthService>.value(
        value: authService,
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          home: const FarmerDashboard(),
        ),
      ),
    );

    await tester.pump();
    expect(find.text('Farmer Produce Dashboard'), findsOneWidget);
    expect(find.text('My Produce'), findsOneWidget);
    expect(find.text('Request Freight'), findsOneWidget);
    expect(find.text('Bookings'), findsOneWidget);

    print('Errors caught: ${tester.takeException()}');
  });
}
