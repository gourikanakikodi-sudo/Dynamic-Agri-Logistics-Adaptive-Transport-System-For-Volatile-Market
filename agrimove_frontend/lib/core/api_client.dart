import 'dart:convert';

import 'package:http/http.dart' as http;

import 'auth_service.dart';
import 'api_config.dart';
import 'constants.dart';
import 'nav_service.dart';

/// Centralised HTTP client with automatic JWT refresh.
///
/// Flow on 401 response:
///   1. Call [AuthService.refreshAccessToken()] — reads the stored refresh
///      token JWT, sends it as `Cookie: refreshToken=<value>`, stores the
///      new access token (and rotated refresh token from Set-Cookie).
///   2. If refresh succeeds → retry the original request once with the new
///      access token.
///   3. If refresh fails (expired, revoked, network error) → call
///      [_forceLogout]: clears all local storage and navigates to /login.
///
/// Loop guard: [isRetry] flag on every internal call — a retried request
/// that itself returns 401 triggers force-logout immediately (never loops).
///
/// Returns { 'ok': bool, 'data': dynamic, 'message': String?,
///            'statusCode': int? }.
class ApiClient {
  // ── Public API ─────────────────────────────────────────────────────────────

  static Future<Map<String, dynamic>> get(
    String path, {
    Map<String, String>? query,
  }) =>
      _execute(
        () async {
          final token = await AuthService.getAccessToken();
          return http.get(_uri(path, query), headers: _headers(token));
        },
        path: path,
        query: query,
      );

  static Future<Map<String, dynamic>> post(
    String path, {
    Map<String, dynamic>? body,
  }) =>
      _execute(
        () async {
          final token = await AuthService.getAccessToken();
          return http.post(
            _uri(path),
            headers: _headers(token),
            body: jsonEncode(body ?? {}),
          );
        },
        path: path,
        body: body,
        method: 'POST',
      );

  static Future<Map<String, dynamic>> patch(
    String path, {
    Map<String, dynamic>? body,
  }) =>
      _execute(
        () async {
          final token = await AuthService.getAccessToken();
          return http.patch(
            _uri(path),
            headers: _headers(token),
            body: jsonEncode(body ?? {}),
          );
        },
        path: path,
        body: body,
        method: 'PATCH',
      );

  static Future<Map<String, dynamic>> delete(String path) => _execute(
        () async {
          final token = await AuthService.getAccessToken();
          return http.delete(_uri(path), headers: _headers(token));
        },
        path: path,
        method: 'DELETE',
      );

  // ── Core executor with refresh + retry ─────────────────────────────────────

  static Future<Map<String, dynamic>> _execute(
    Future<http.Response> Function() request, {
    required String path,
    Map<String, String>? query,
    Map<String, dynamic>? body,
    String method = 'GET',
    bool isRetry = false,
  }) async {
    try {
      final res = await request().timeout(_timeout);

      // Fast path — success or a non-auth error
      if (res.statusCode != 401) return _parse(res);

      // ── 401 received ─────────────────────────────────────────────────────
      if (isRetry) {
        // Retry also returned 401 — refresh token is gone / revoked.
        await _forceLogout();
        return _err('Session expired. Please log in again.', statusCode: 401);
      }

      // Attempt token refresh
      final refreshed = await AuthService.refreshAccessToken();

      if (!refreshed) {
        await _forceLogout();
        return _err('Session expired. Please log in again.', statusCode: 401);
      }

      // Retry original request with the new access token
      return await _execute(
        () async {
          final newToken = await AuthService.getAccessToken();
          return _buildRetryRequest(method, path, query, body, newToken);
        },
        path: path,
        query: query,
        body: body,
        method: method,
        isRetry: true, // prevent infinite loop
      );
    } catch (e) {
      return _err(e.toString());
    }
  }

  /// Builds the correct [http.Request] type for a retry given [method].
  static Future<http.Response> _buildRetryRequest(
    String method,
    String path,
    Map<String, String>? query,
    Map<String, dynamic>? body,
    String? token,
  ) {
    final uri = _uri(path, query);
    final headers = _headers(token);
    final encoded = jsonEncode(body ?? {});

    switch (method) {
      case 'POST':
        return http
            .post(uri, headers: headers, body: encoded)
            .timeout(_timeout);
      case 'PATCH':
        return http
            .patch(uri, headers: headers, body: encoded)
            .timeout(_timeout);
      case 'DELETE':
        return http.delete(uri, headers: headers).timeout(_timeout);
      case 'GET':
      default:
        return http.get(uri, headers: headers).timeout(_timeout);
    }
  }

  // ── Force logout ────────────────────────────────────────────────────────────

  static Future<void> _forceLogout() async {
    await AuthService.logout();
    NavService.pushReplacementNamed(AppRoutes.login);
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────

  static const _timeout = Duration(seconds: 15);

  static Uri _uri(String path, [Map<String, String>? query]) {
    final base = '${ApiConfig.baseUrl}$path';
    if (query == null || query.isEmpty) return Uri.parse(base);
    return Uri.parse(base).replace(queryParameters: query);
  }

  static Map<String, String> _headers(String? token) => {
        'Content-Type': 'application/json',
        if (token != null) 'Authorization': 'Bearer $token',
      };

  static Map<String, dynamic> _parse(http.Response res) {
    try {
      final decoded = jsonDecode(res.body);

      if (decoded is! Map<String, dynamic>) {
        return {
          'ok': false,
          'statusCode': res.statusCode,
          'message': 'Invalid server response (${res.statusCode})',
        };
      }

      if (res.statusCode >= 200 &&
          res.statusCode < 300 &&
          decoded['success'] == true) {
        return {
          'ok': true,
          'data': decoded['data'],
          'statusCode': res.statusCode,
        };
      }

      return {
        'ok': false,
        'statusCode': res.statusCode,
        'message': decoded['message'] is String
            ? decoded['message'] as String
            : 'Request failed (${res.statusCode})',
      };
    } catch (_) {
      return {
        'ok': false,
        'statusCode': res.statusCode,
        'message': 'Invalid server response (${res.statusCode})',
      };
    }
  }

  static Map<String, dynamic> _err(String message, {int? statusCode}) => {
        'ok': false,
        'statusCode': statusCode,
        'message': message,
      };
}
