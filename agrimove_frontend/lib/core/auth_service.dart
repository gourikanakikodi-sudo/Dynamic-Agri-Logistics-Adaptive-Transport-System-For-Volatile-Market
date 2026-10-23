import 'dart:async';
import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'api_config.dart';
import 'constants.dart';
import 'storage_keys.dart';

// ── Result classes ─────────────────────────────────────────────────────────

/// Result returned by [AuthService.register].
class RegisterResult {
  final bool success;
  final String? message;
  final String? errorMessage;

  const RegisterResult._({
    required this.success,
    this.message,
    this.errorMessage,
  });

  factory RegisterResult.ok(String message) =>
      RegisterResult._(success: true, message: message);

  factory RegisterResult.fail(String error) =>
      RegisterResult._(success: false, errorMessage: error);
}

/// Result returned by [AuthService.login].
/// [route] is the named route to push on success.
/// [requiresEmailVerification] is true when the backend returns HTTP 403
/// because the account exists but the email has not been verified yet.
class LoginResult {
  final bool success;
  final String? route;
  final String? errorMessage;
  final bool requiresEmailVerification;

  const LoginResult._({
    required this.success,
    this.route,
    this.errorMessage,
    this.requiresEmailVerification = false,
  });

  factory LoginResult.ok(String route) =>
      LoginResult._(success: true, route: route);

  factory LoginResult.fail(String error) =>
      LoginResult._(success: false, errorMessage: error);

  /// Used when the backend returns HTTP 403 for an unverified email.
  factory LoginResult.unverified(String message) => LoginResult._(
        success: false,
        errorMessage: message,
        requiresEmailVerification: true,
      );
}

/// Result returned by [AuthService.verifyEmail].
class VerifyEmailResult {
  final bool success;
  final String? route;
  final String? errorMessage;

  const VerifyEmailResult._({
    required this.success,
    this.route,
    this.errorMessage,
  });

  factory VerifyEmailResult.ok(String route) =>
      VerifyEmailResult._(success: true, route: route);

  factory VerifyEmailResult.fail(String message) =>
      VerifyEmailResult._(success: false, errorMessage: message);
}

// ── AuthService ────────────────────────────────────────────────────────────

class AuthService {
  static const _storage = FlutterSecureStorage();

  // ── Refresh-loop guard ────────────────────────────────────────────────────
  // Prevents concurrent / cascading refresh attempts.
  // Set to true while a refresh call is in-flight; cleared on success or failure.
  static bool _refreshInProgress = false;
  static Completer<bool>? _refreshCompleter;

  // ── Register ──────────────────────────────────────────────────────────────

  /// POST /api/v1/auth/register
  /// Body: { fullName, email, phone, password, role }
  /// Returns 201 on success — no token issued. Backend sends OTP to email.
  static Future<RegisterResult> register({
    required String fullName,
    required String email,
    required String phone,
    required String password,
    required String role,
  }) async {
    try {
      final response = await http
          .post(
            Uri.parse(ApiConfig.register),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode({
              'fullName': fullName.trim(),
              'email': email.trim().toLowerCase(),
              'phone': phone.trim(),
              'password': password,
              'role': role,
            }),
          )
          .timeout(const Duration(seconds: 15));

      final body = jsonDecode(response.body) as Map<String, dynamic>;

      if (response.statusCode == 201 && body['success'] == true) {
        final msg = (body['message'] as String?) ??
            'Registration successful. Please check your email for the verification code.';
        return RegisterResult.ok(msg);
      }

      final message = (body['message'] as String?) ??
          'Registration failed. Please try again.';
      return RegisterResult.fail(message);
    } on http.ClientException catch (e) {
      return RegisterResult.fail('Cannot reach server: ${e.message}');
    } catch (_) {
      return RegisterResult.fail(
          'Unexpected error. Check your connection and try again.');
    }
  }

  // ── Login ─────────────────────────────────────────────────────────────────

  /// POST /api/v1/auth/login
  /// Body: { email, password }
  /// On success stores accessToken + refreshToken (from Set-Cookie) + user data.
  static Future<LoginResult> login(String email, String password) async {
    try {
      final response = await http
          .post(
            Uri.parse(ApiConfig.login),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode({
              'email': email.trim().toLowerCase(),
              'password': password,
            }),
          )
          .timeout(const Duration(seconds: 15));

      final body = jsonDecode(response.body) as Map<String, dynamic>;

      if (response.statusCode == 200 && body['success'] == true) {
        final data = body['data'] as Map<String, dynamic>;
        final user = data['user'] as Map<String, dynamic>;
        final token = data['accessToken'] as String;
        final role = (user['role'] ?? '') as String;

        await _storeSession(
          response: response,
          accessToken: token,
          user: user,
        );

        return LoginResult.ok(_roleToRoute(role));
      }

      // HTTP 403 = account exists but email not yet verified
      if (response.statusCode == 403) {
        final message = (body['message'] as String?) ??
            'Please verify your email address before logging in.';
        return LoginResult.unverified(message);
      }

      final message =
          (body['message'] as String?) ?? 'Login failed. Please try again.';
      return LoginResult.fail(message);
    } on http.ClientException catch (e) {
      return LoginResult.fail('Cannot reach server: ${e.message}');
    } catch (_) {
      return LoginResult.fail(
          'Unexpected error. Check your connection and try again.');
    }
  }

  // ── Verify Email OTP ──────────────────────────────────────────────────────

  /// POST /api/v1/auth/verify-email
  /// Body: { email, otp }
  /// On success stores accessToken + refreshToken (from Set-Cookie) + user data.
  static Future<VerifyEmailResult> verifyEmail({
    required String email,
    required String otp,
  }) async {
    try {
      final response = await http
          .post(
            Uri.parse(ApiConfig.verifyEmail),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode({
              'email': email.trim().toLowerCase(),
              'otp': otp.trim(),
            }),
          )
          .timeout(const Duration(seconds: 15));

      final body = jsonDecode(response.body) as Map<String, dynamic>;

      if (response.statusCode == 200 && body['success'] == true) {
        final data = body['data'] as Map<String, dynamic>;
        final user = data['user'] as Map<String, dynamic>;
        final token = data['accessToken'] as String;
        final role = (user['role'] ?? '') as String;

        await _storeSession(
          response: response,
          accessToken: token,
          user: user,
        );

        return VerifyEmailResult.ok(_roleToRoute(role));
      }

      final message =
          (body['message'] as String?) ?? 'Email verification failed.';
      return VerifyEmailResult.fail(message);
    } on http.ClientException catch (e) {
      return VerifyEmailResult.fail('Cannot reach server: ${e.message}');
    } catch (_) {
      return VerifyEmailResult.fail('Unexpected error. Please try again.');
    }
  }

  // ── Resend OTP ────────────────────────────────────────────────────────────

  /// POST /api/v1/auth/resend-otp
  /// Body: { email }
  /// Returns null on success, or an error message string on failure.
  static Future<String?> resendOtp(String email) async {
    try {
      final response = await http
          .post(
            Uri.parse(ApiConfig.resendOtp),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode({'email': email.trim().toLowerCase()}),
          )
          .timeout(const Duration(seconds: 15));

      final body = jsonDecode(response.body) as Map<String, dynamic>;

      if (response.statusCode == 200 && body['success'] == true) {
        return null; // success — no error
      }

      return (body['message'] as String?) ?? 'Could not resend OTP.';
    } catch (_) {
      return 'Could not resend OTP. Check your connection.';
    }
  }

  // ── Forgot Password ───────────────────────────────────────────────────────

  /// POST /api/v1/auth/forgot-password
  /// Body: { email }
  ///
  /// The backend ALWAYS returns 200 regardless of whether the email exists
  /// (prevents account enumeration). A reset OTP is sent to the email if
  /// an account is found. Returns null on success, error message on failure.
  ///
  /// Anti-spam: the backend rejects a second request while the OTP is still
  /// valid — the error message is forwarded to the caller.
  static Future<String?> forgotPassword(String email) async {
    try {
      final response = await http
          .post(
            Uri.parse(ApiConfig.forgotPassword),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode({'email': email.trim().toLowerCase()}),
          )
          .timeout(const Duration(seconds: 15));

      final body = jsonDecode(response.body) as Map<String, dynamic>;

      if (response.statusCode == 200 && body['success'] == true) {
        return null; // success
      }

      return (body['message'] as String?) ??
          'Could not send reset code. Please try again.';
    } on http.ClientException catch (e) {
      return 'Cannot reach server: ${e.message}';
    } catch (_) {
      return 'Unexpected error. Check your connection and try again.';
    }
  }

  // ── Reset Password ────────────────────────────────────────────────────────

  /// POST /api/v1/auth/reset-password
  /// Body: { email, otp, newPassword, confirmPassword }
  ///
  /// Backend validates OTP, updates password, invalidates ALL active sessions
  /// (refreshTokens cleared), and clears the cookie.
  /// No token is issued — user must log in again after reset.
  ///
  /// Returns null on success, error message string on failure.
  static Future<String?> resetPassword({
    required String email,
    required String otp,
    required String newPassword,
    required String confirmPassword,
  }) async {
    try {
      final response = await http
          .post(
            Uri.parse(ApiConfig.resetPassword),
            headers: {'Content-Type': 'application/json'},
            body: jsonEncode({
              'email': email.trim().toLowerCase(),
              'otp': otp.trim(),
              'newPassword': newPassword,
              'confirmPassword': confirmPassword,
            }),
          )
          .timeout(const Duration(seconds: 15));

      final body = jsonDecode(response.body) as Map<String, dynamic>;

      if (response.statusCode == 200 && body['success'] == true) {
        return null; // success — user must navigate to login
      }

      return (body['message'] as String?) ??
          'Password reset failed. Please try again.';
    } on http.ClientException catch (e) {
      return 'Cannot reach server: ${e.message}';
    } catch (_) {
      return 'Unexpected error. Check your connection and try again.';
    }
  }

  // ── Token Refresh ─────────────────────────────────────────────────────────

  /// POST /api/v1/auth/refresh
  ///
  /// The backend expects the refresh token as an HttpOnly cookie.
  /// Flutter's http client does not manage cookies automatically, so we:
  ///   1. Read the stored refresh token JWT from secure storage.
  ///   2. Send it in the `Cookie: refreshToken=<value>` request header.
  ///   3. Parse the new refresh token from the `Set-Cookie` response header.
  ///   4. Store both the new access token and new refresh token.
  ///
  /// Returns true on success, false on any failure.
  /// Concurrent callers wait on a single shared [Completer] — only one
  /// refresh HTTP call is ever in-flight at a time.
  static Future<bool> refreshAccessToken() async {
    // If a refresh is already in-flight, wait for it instead of making a
    // second concurrent request (which would invalidate the first token).
    if (_refreshInProgress) {
      return _refreshCompleter?.future ?? Future.value(false);
    }

    _refreshInProgress = true;
    _refreshCompleter = Completer<bool>();

    try {
      final storedRefreshToken =
          await _storage.read(key: StorageKeys.refreshToken);

      if (storedRefreshToken == null || storedRefreshToken.isEmpty) {
        _refreshCompleter!.complete(false);
        return false;
      }

      final response = await http.post(
        Uri.parse(ApiConfig.refresh),
        headers: {
          'Content-Type': 'application/json',
          // Manually send the refresh token as a cookie header.
          // The backend reads it via req.cookies.refreshToken (cookie-parser).
          'Cookie': 'refreshToken=$storedRefreshToken',
        },
      ).timeout(const Duration(seconds: 15));

      if (response.statusCode == 200) {
        final body = jsonDecode(response.body) as Map<String, dynamic>;
        if (body['success'] == true) {
          final data = body['data'] as Map<String, dynamic>;
          final newAccess = data['accessToken'] as String?;

          if (newAccess == null || newAccess.isEmpty) {
            _refreshCompleter!.complete(false);
            return false;
          }

          // Store new access token
          await _storage.write(key: StorageKeys.accessToken, value: newAccess);

          // Parse and store new refresh token from Set-Cookie header (rotation)
          final newRefresh =
              _parseCookieValue(response.headers['set-cookie'], 'refreshToken');
          if (newRefresh != null && newRefresh.isNotEmpty) {
            await _storage.write(
                key: StorageKeys.refreshToken, value: newRefresh);
          }

          _refreshCompleter!.complete(true);
          return true;
        }
      }

      // Any non-200 or success:false → refresh failed
      _refreshCompleter!.complete(false);
      return false;
    } catch (_) {
      _refreshCompleter!.complete(false);
      return false;
    } finally {
      _refreshInProgress = false;
      _refreshCompleter = null;
    }
  }

  // ── Logout ────────────────────────────────────────────────────────────────

  /// Invalidates the current session on the server (removes this device's
  /// refresh token from the DB), clears the cookie, then wipes local storage.
  ///
  /// Best-effort: if the server call fails (e.g. network is down or token is
  /// already expired), local storage is still cleared so the user is logged out.
  static Future<void> logout() async {
    try {
      final accessToken = await _storage.read(key: StorageKeys.accessToken);
      final refreshToken = await _storage.read(key: StorageKeys.refreshToken);

      // POST /api/v1/auth/logout — requires Bearer token (authenticate middleware)
      // and the refreshToken cookie so the backend can revoke this specific session.
      if (accessToken != null && accessToken.isNotEmpty) {
        await http.post(
          Uri.parse(ApiConfig.logout),
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer $accessToken',
            if (refreshToken != null && refreshToken.isNotEmpty)
              'Cookie': 'refreshToken=$refreshToken',
          },
        ).timeout(const Duration(seconds: 10));
      }
    } catch (_) {
      // Ignore — we always clear local storage regardless
    } finally {
      await _storage.deleteAll();
    }
  }

  // ── Storage helpers ───────────────────────────────────────────────────────

  static Future<bool> isLoggedIn() async =>
      (await _storage.read(key: StorageKeys.accessToken)) != null;

  static Future<String?> getAccessToken() async =>
      _storage.read(key: StorageKeys.accessToken);

  static Future<String?> getRefreshToken() async =>
      _storage.read(key: StorageKeys.refreshToken);

  static Future<String?> getRole() async =>
      _storage.read(key: StorageKeys.userRole);

  static Future<String?> getUserId() async =>
      _storage.read(key: StorageKeys.userId);

  static Future<String?> getUserEmail() async =>
      _storage.read(key: StorageKeys.userEmail);

  static Future<String?> getFullName() async =>
      _storage.read(key: StorageKeys.userFullName);

  // ── Private helpers ───────────────────────────────────────────────────────

  /// Writes accessToken, user fields, and the refreshToken extracted from
  /// the `Set-Cookie` response header to secure storage.
  static Future<void> _storeSession({
    required http.Response response,
    required String accessToken,
    required Map<String, dynamic> user,
  }) async {
    await _storage.write(key: StorageKeys.accessToken, value: accessToken);
    await _storage.write(
        key: StorageKeys.userRole, value: user['role']?.toString() ?? '');
    await _storage.write(
        key: StorageKeys.userId, value: user['_id']?.toString() ?? '');
    await _storage.write(
        key: StorageKeys.userEmail, value: user['email']?.toString() ?? '');
    await _storage.write(
        key: StorageKeys.userFullName,
        value: user['fullName']?.toString() ?? '');

    // Extract the refresh token JWT from the Set-Cookie header.
    // The backend sets one cookie named "refreshToken" on every login/verify.
    // Dart's http package exposes response.headers as Map<String, String>,
    // so the single Set-Cookie value is accessible via 'set-cookie'.
    // Format: "refreshToken=<jwt>; Path=/api/v1/auth; HttpOnly; ..."
    final refreshToken =
        _parseCookieValue(response.headers['set-cookie'], 'refreshToken');
    if (refreshToken != null && refreshToken.isNotEmpty) {
      await _storage.write(key: StorageKeys.refreshToken, value: refreshToken);
    }
  }

  /// Parses the value of a named cookie from a raw Set-Cookie header string.
  ///
  /// [setCookieHeader] — the full `set-cookie` header value, e.g.:
  ///   "refreshToken=eyJhbGc...; Path=/api/v1/auth; HttpOnly; SameSite=Strict"
  ///
  /// Returns the cookie value (the JWT string), or null if not found.
  ///
  /// Handles both a single cookie string and the comma-joined form that
  /// Dart's http package produces when there are multiple Set-Cookie headers.
  static String? _parseCookieValue(String? setCookieHeader, String cookieName) {
    if (setCookieHeader == null || setCookieHeader.isEmpty) return null;

    // Split on ', ' boundary that separates multiple folded Set-Cookie entries.
    // Each segment looks like: "name=value; attr; attr"
    // We only need the first name=value pair from each segment.
    for (final segment
        in setCookieHeader.split(RegExp(r',\s*(?=[A-Za-z]+=)'))) {
      final nameValuePart = segment.split(';').first.trim();
      final eqIndex = nameValuePart.indexOf('=');
      if (eqIndex < 0) continue;

      final name = nameValuePart.substring(0, eqIndex).trim();
      final value = nameValuePart.substring(eqIndex + 1).trim();

      if (name == cookieName && value.isNotEmpty) return value;
    }

    return null;
  }

  // ── Route mapping ─────────────────────────────────────────────────────────

  /// Maps a backend role string to the correct named dashboard route.
  static String _roleToRoute(String backendRole) {
    switch (backendRole.toUpperCase()) {
      case UserRole.farmer:
        return AppRoutes.farmer;
      case UserRole.buyer:
        return AppRoutes.buyer;
      case UserRole.agent:
        return AppRoutes.agent;
      case UserRole.logisticsProvider:
        return AppRoutes.logisticsProvider;
      case UserRole.driver:
        return AppRoutes.driver;
      case UserRole.admin:
      case UserRole.superAdmin:
        return AppRoutes.admin;
      default:
        return AppRoutes.login;
    }
  }
}
