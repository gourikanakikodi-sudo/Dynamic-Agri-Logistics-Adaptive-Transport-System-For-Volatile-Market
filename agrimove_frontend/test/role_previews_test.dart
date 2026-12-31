import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:farmer_logistics_mobile/main.dart';
import 'package:farmer_logistics_mobile/screens/agent_dashboard.dart';
import 'package:farmer_logistics_mobile/screens/admin_dashboard.dart';
import 'package:farmer_logistics_mobile/screens/farmer_dashboard.dart';
import 'package:farmer_logistics_mobile/screens/driver_dashboard.dart';
import 'responsive_screens_test.dart' as fixtures;

const capture = bool.fromEnvironment('CAPTURE_UI');
const accounts = [
  ('Farmer', 'Ramesh Patil', '+919000000002', FarmerDashboard),
  ('Agent', 'Priya Sharma', '+919000000003', AgentDashboard),
  ('Driver', 'Suresh Kumar', '+919000000004', DriverDashboard),
  ('Admin', 'System Admin', '+919000000001', AdminDashboard),
];

Future<void> loadFonts() async {
  final root = Platform.environment['FLUTTER_ROOT'] ??
      File(Platform.resolvedExecutable).parent.parent.parent.parent.parent.path;
  for (final entry in {
    'Roboto': [
      'Roboto-Regular.ttf',
      'Roboto-Medium.ttf',
      'Roboto-Bold.ttf',
      'Roboto-Black.ttf'
    ],
    'MaterialIcons': ['MaterialIcons-Regular.otf']
  }.entries) {
    final loader = FontLoader(entry.key);
    for (final file in entry.value) {
      loader.addFont(Future.value(ByteData.sublistView(
          File('$root/bin/cache/artifacts/material_fonts/$file')
              .readAsBytesSync())));
    }
    await loader.load();
  }
}

Future<void> save(WidgetTester tester, GlobalKey key, String name) async {
  if (!capture) return;
  await tester.runAsync(() async {
    final boundary =
        key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    final image = await boundary.toImage(pixelRatio: 1);
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    image.dispose();
    File('screenshots/$name.png')
      ..createSync(recursive: true)
      ..writeAsBytesSync(bytes!.buffer.asUint8List());
  });
}

void main() {
  if (capture) setUpAll(loadFonts);
  final users = [
    for (final (role, name, phone, _) in accounts)
      {
        'id': role.toLowerCase(),
        'phone': phone,
        'fullName': name,
        'role': role.toUpperCase()
      }
  ];
  for (final (device, size) in [
    ('mobile', const Size(390, 844)),
    ('desktop', const Size(1366, 900))
  ]) {
    for (final (role, _, phone, dashboard) in accounts) {
      testWidgets('$device demo sign-in opens $role dashboard', (t) async {
        SharedPreferences.setMockInitialValues({});
        t.view.devicePixelRatio = 1;
        t.view.physicalSize = size;
        addTearDown(t.view.resetPhysicalSize);
        addTearDown(t.view.resetDevicePixelRatio);
        final key = GlobalKey();
        final requests = <dynamic>[];
        final client = MockClient((req) async {
          final path = req.url.path;
          if (path.endsWith('/health'))
            return http.Response('{"status":"UP"}', 200);
          if (path.endsWith('/auth/login')) {
            final body = jsonDecode(req.body);
            requests.add(body);
            final user = users.singleWhere((u) => u['phone'] == body['phone']);
            return http.Response(
                jsonEncode({
                  'success': true,
                  'data': {'accessToken': 'demo-$role', 'user': user}
                }),
                200);
          }
          if (path.endsWith('/users'))
            return http.Response(
                jsonEncode({'success': true, 'data': users}), 200);
          return fixtures.respond(req);
        });
        await http.runWithClient(() async {
          await t.pumpWidget(RepaintBoundary(
              key: key, child: const DynamicAgriLogisticsApp()));
          await t.pumpAndSettle();
          expect(find.text('Logistics'), findsOneWidget);
          if (role == 'Farmer') await save(t, key, 'login-$device');
          await t.ensureVisible(find.text(role));
          await t.tap(find.text(role));
          await t.pumpAndSettle();
          final submit = find.text('Sign In to AgriMove');
          await t.ensureVisible(submit);
          await t.tap(submit);
          await t.pumpAndSettle();
          expect(requests, [
            {'phone': phone, 'password': 'Password123!'}
          ]);
          expect(find.byType(dashboard), findsOneWidget);
          expect(
              find.byType(CircularProgressIndicator).evaluate().where(
                  (e) => (e.widget as CircularProgressIndicator).value == null),
              isEmpty);
          expect(t.takeException(), isNull);
          await save(t, key, '${role.toLowerCase()}-$device');
          await t.pumpWidget(const SizedBox.shrink());
        }, () => client);
      });
    }
  }
}
