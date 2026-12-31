import 'dart:io';
import 'package:flutter/services.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:farmer_logistics_mobile/main.dart';
import 'package:farmer_logistics_mobile/services/api_service.dart';

void main() {
  testWidgets('live four-role shipment', (t) async {
    expect(ApiService.baseUrl, 'http://127.0.0.1:5321/api/v1');
    // Flutter's test renderer has no native path_provider channel for map tiles.
    final cache = Directory('build/live-map-cache').absolute
      ..createSync(recursive: true);
    const channel = MethodChannel('plugins.flutter.io/path_provider');
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(channel, (call) async {
      if (call.method == 'getApplicationCacheDirectory') return cache.path;
      throw MissingPluginException(call.method);
    });
    addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
    final old = HttpOverrides.current;
    HttpOverrides.global = null;
    addTearDown(() => HttpOverrides.global = old);
    t.view.physicalSize = const Size(1360, 1150);
    t.view.devicePixelRatio = 1;
    Future<void> tick() async {
      await t.runAsync(
          () => Future<void>.delayed(const Duration(milliseconds: 80)));
      await t.pump(const Duration(milliseconds: 200));
    }

    Future<void> wait(Finder f) async {
      for (int n = 0; n < 80 && f.evaluate().isEmpty; n++) {
        await tick();
      }
      if (f.evaluate().isEmpty)
        fail(
            'Missing $f. Visible: ${t.widgetList<Text>(find.byType(Text)).map((e) => e.data).take(45).join(" / ")}');
      await t.pump(const Duration(milliseconds: 500));
      await tick();
    }

    Future<void> tap(String label) async {
      await wait(find.text(label));
      final f = find.text(label).first;
      await t.ensureVisible(f);
      await t.pump();
      await t.tap(f);
      debugPrint(label);
      await tick();
      await tick();
      await tick();
    }

    final sessions = <String, String>{};
    Future<void> login(String role) async {
      await t.pumpWidget(const SizedBox.shrink());
      SharedPreferences.setMockInitialValues(
          {if (sessions.containsKey(role)) 'auth_token': sessions[role]!});
      await t.pumpWidget(const DynamicAgriLogisticsApp());
      await tick();
      if (sessions.containsKey(role)) return;
      await tap(role);
      await tap('Sign In to AgriMove');
      for (int i = 0; i < 60; i++) {
        await tick();
        final token =
            (await SharedPreferences.getInstance()).getString('auth_token');
        if (token != null) {
          sessions[role] = token;
          break;
        }
      }
      expect(sessions[role], isNotEmpty);
      debugPrint('Signed in as $role');
    }

    Future<void> menu(String item) async {
      final f = find.byTooltip('Shipment records');
      await wait(f);
      await t.tap(f);
      await tick();
      await tick();
      await tap(item);
    }

    Future<void> field(int i, String value) async {
      final f = find.byType(TextField).at(i);
      await t.ensureVisible(f);
      await t.enterText(f, value);
      await t.pump();
    }

    const from = String.fromEnvironment('FROM', defaultValue: 'Farmer');
    if (['Farmer', 'Produce'].contains(from)) {
      await login('Farmer');
      if (from == 'Farmer') {
        await tap('List New Crop');
        await field(0, 'Tomato');
        await field(1, '500');
        await field(2, '32');
        await field(3, 'Kolar');
        await tap('Publish Produce');
      }
      for (var i = 0; i < 12; i++) {
        await tick();
      }
      await wait(find.textContaining('Tomato'));
      await tap('Request Freight');
      await tap('10-Ton Refrigerated Truck');
      await tap('15-Ton Flatbed Truck');
      await tap('Submit Freight Request');
      await tap('Wait for agent quotations');
    }
    if (['Farmer', 'Produce', 'Agent'].contains(from)) {
      await login('Agent');
      await menu('Transport requests');
      await tap('Send quotation');
      await field(0, '2400');
      await tap('Save quote');
      await wait(find.text('Saved'));
    }
    if (['Farmer', 'Produce', 'Agent', 'Quote'].contains(from)) {
      await login('Farmer');
      await menu('Quotations');
      await tap('Accept and book');
      await wait(find.text('Saved'));
    }
    if (!['Driver', 'Admin'].contains(from)) {
      await login('Agent');
      await tap('Dispatch Console');
      await tap('Pair Driver & Vehicle');
      await wait(find.textContaining('Suresh Kumar'));
      await t.tap(find.textContaining('Suresh Kumar').last);
      await tick();
      await tick();
      await tap('Confirm');
      await wait(find.text('Shipment updated'));
    }
    if (from != 'Admin') {
      await login('Driver');
      await tap('Start Trip');
      for (int i = 0; i < 10; i++) {
        await tick();
      }
      for (final label in [
        'Start Trip — Head to Pickup',
        'Arrived at Pickup Location',
        'Confirm Cargo Loaded',
        'Depart — Start Transit',
        'Arrived at Delivery Point',
        'Ready to Hand Over Cargo',
        'Confirm Cargo Delivered'
      ]) {
        for (int i = 0;
            i < 60 &&
                find.byType(CircularProgressIndicator).evaluate().isNotEmpty;
            i++) {
          await tick();
        }
        await tap(label);
        if (label == 'Confirm Cargo Delivered') {
          await field(1, '498');
          await field(2, 'https://example.org/delivery/123');
          await field(3, '25 crates');
        }
        await tap('Confirm Update');
        for (int i = 0; i < 6; i++) {
          await tick();
        }
        if (label.startsWith('Depart')) {
          await wait(find.text('Log Checkpoint'));
          await tap('Log Checkpoint');
          await field(0, 'Hoskote');
          await field(1, '13.07');
          await field(2, '77.79');
          await field(3, 'Crossed toll plaza');
          await tap('Save Checkpoint');
          await wait(find.text('Checkpoint logged successfully'));
        }
      }
      await wait(find.textContaining('DELIVERED'));
    }
    await login('Admin');
    await menu('Invoices');
    await wait(find.textContaining('INV-'));
    await login('Farmer');
    await menu('Invoices');
    await wait(find.textContaining('INV-'));
    await login('Agent');
    await tap('Invoices');
    await wait(find.textContaining('INV-'));
    await t.pumpWidget(const SizedBox.shrink());
  }, timeout: const Timeout(Duration(minutes: 3)));
}
