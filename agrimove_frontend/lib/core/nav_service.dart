import 'package:flutter/material.dart';

/// Holds a global [NavigatorState] key so that code outside the widget tree
/// (e.g. [ApiClient]) can perform navigation — specifically the force-logout
/// redirect to [AppRoutes.login] when a token refresh fails.
///
/// The key is registered on the root [MaterialApp.navigatorKey] in main.dart.
class NavService {
  NavService._();

  static final GlobalKey<NavigatorState> navigatorKey =
      GlobalKey<NavigatorState>();

  /// Replaces the entire navigation stack with [routeName].
  /// Safe to call from non-widget code (e.g. ApiClient).
  static void pushReplacementNamed(String routeName) {
    navigatorKey.currentState?.pushNamedAndRemoveUntil(
      routeName,
      (_) => false, // remove all previous routes
    );
  }
}
