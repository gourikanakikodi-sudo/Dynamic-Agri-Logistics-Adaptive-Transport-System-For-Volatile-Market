import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:farmer_logistics_mobile/theme/app_theme.dart';
import 'package:farmer_logistics_mobile/widgets/widgets.dart';

void main() {
  Widget testWrapper(Widget child) {
    return MaterialApp(
      theme: AppTheme.lightTheme,
      home: Scaffold(
        body: child,
      ),
    );
  }

  testWidgets('AppStatCard renders title, value and icon', (tester) async {
    await tester.pumpWidget(
      testWrapper(
        const AppStatCard(
          title: 'Active Crops',
          value: '12 Listings',
          icon: Icons.eco,
          trendText: '+5% this month',
        ),
      ),
    );

    expect(find.text('Active Crops'), findsOneWidget);
    expect(find.text('12 Listings'), findsOneWidget);
    expect(find.text('+5% this month'), findsOneWidget);
    expect(find.byIcon(Icons.eco), findsOneWidget);
  });

  testWidgets('StatusBadge renders correctly for various domain statuses', (tester) async {
    await tester.pumpWidget(
      testWrapper(
        const Column(
          children: [
            StatusBadge(status: 'AVAILABLE'),
            StatusBadge(status: 'IN_TRANSIT'),
            StatusBadge(status: 'DELIVERED'),
            StatusBadge(status: 'FARMER'),
          ],
        ),
      ),
    );

    expect(find.text('Available'), findsOneWidget);
    expect(find.text('In Transit'), findsOneWidget);
    expect(find.text('Delivered'), findsOneWidget);
    expect(find.text('Farmer'), findsOneWidget);
  });

  testWidgets('SectionHeader renders title, subtitle and action', (tester) async {
    bool tapped = false;
    await tester.pumpWidget(
      testWrapper(
        SectionHeader(
          title: 'Produce Catalog',
          subtitle: 'Available fresh harvests',
          actionText: 'View All',
          onAction: () => tapped = true,
        ),
      ),
    );

    expect(find.text('Produce Catalog'), findsOneWidget);
    expect(find.text('Available fresh harvests'), findsOneWidget);
    expect(find.text('View All'), findsOneWidget);

    await tester.tap(find.text('View All'));
    expect(tapped, isTrue);
  });

  testWidgets('AppEmptyState renders title, message and action', (tester) async {
    bool tapped = false;
    await tester.pumpWidget(
      testWrapper(
        AppEmptyState(
          title: 'No produce found',
          message: 'Add your first harvest listing to start receiving transport offers.',
          actionLabel: 'Add Produce',
          onAction: () => tapped = true,
        ),
      ),
    );

    expect(find.text('No produce found'), findsOneWidget);
    expect(find.text('Add your first harvest listing to start receiving transport offers.'), findsOneWidget);
    expect(find.text('Add Produce'), findsOneWidget);

    await tester.tap(find.text('Add Produce'));
    expect(tapped, isTrue);
  });

  testWidgets('AppErrorState renders error message and retry action', (tester) async {
    bool retried = false;
    await tester.pumpWidget(
      testWrapper(
        AppErrorState(
          message: 'Server unreachable. Check your network.',
          onRetry: () => retried = true,
        ),
      ),
    );

    expect(find.text('Server unreachable. Check your network.'), findsOneWidget);
    expect(find.text('Retry Connection'), findsOneWidget);

    await tester.tap(find.text('Retry Connection'));
    expect(retried, isTrue);
  });

  testWidgets('MaxContentWidth clamps width to maxWidth', (tester) async {
    await tester.pumpWidget(
      testWrapper(
        const MaxContentWidth(
          maxWidth: 480,
          child: Text('Constrained Content'),
        ),
      ),
    );

    expect(find.text('Constrained Content'), findsOneWidget);
    final finder = find.descendant(
      of: find.byType(MaxContentWidth),
      matching: find.byType(ConstrainedBox),
    );
    final widget = tester.widget<ConstrainedBox>(finder);
    expect(widget.constraints.maxWidth, 480);
  });
}
