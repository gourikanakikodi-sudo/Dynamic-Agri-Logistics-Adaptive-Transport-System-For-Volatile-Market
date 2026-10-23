/// API configuration.
///
/// Change [baseUrl] to point to your running backend.
///
/// For Android emulator use 10.0.2.2 instead of localhost.
class ApiConfig {
  /// Base URL of the AgriMove backend API.
  ///
  /// Override per environment via:
  /// --dart-define=BASE_URL=https://your-server/api/v1
  static const String baseUrl = String.fromEnvironment(
    'BASE_URL',
    defaultValue: 'http://localhost:5000/api/v1',
  );

  // ── Auth endpoints ────────────────────────────────────────────────────────
  static const String register = '$baseUrl/auth/register';
  static const String verifyEmail = '$baseUrl/auth/verify-email';
  static const String resendOtp = '$baseUrl/auth/resend-otp';
  static const String login = '$baseUrl/auth/login';
  static const String refresh = '$baseUrl/auth/refresh';
  static const String logout = '$baseUrl/auth/logout';
  static const String me = '$baseUrl/auth/me';
  static const String forgotPassword = '$baseUrl/auth/forgot-password';
  static const String resetPassword = '$baseUrl/auth/reset-password';

  // ── Logistics Provider endpoints ──────────────────────────────────────────
  static const String logisticsProviders = '$baseUrl/logistics-providers';
  static const String myProvider = '$baseUrl/logistics-providers/me';

  // ── Vehicles endpoints ────────────────────────────────────────────────────
  static const String vehicles = '$baseUrl/vehicles';
  static const String availableVehicles = '$baseUrl/vehicles/available';

  // ── Drivers endpoints ─────────────────────────────────────────────────────
  static const String drivers = '$baseUrl/drivers';
  static const String myDriverProfile = '$baseUrl/drivers/me';
  static const String availableDrivers = '$baseUrl/drivers/available';

  // ── Transport Requests endpoints ──────────────────────────────────────────
  static const String transportRequests = '$baseUrl/transport-requests';

  // ── Bookings endpoints ────────────────────────────────────────────────────
  static const String bookings = '$baseUrl/bookings';

  // ── Trips endpoints ───────────────────────────────────────────────────────
  static const String trips = '$baseUrl/trips';

  // ── Admin endpoints ───────────────────────────────────────────────────────
  static const String adminUsers = '$baseUrl/users';
  static const String adminProviders = '$baseUrl/logistics-providers';
  static const String adminPendingProviders =
      '$baseUrl/admin/logistics-providers/pending';
  static const String adminAuditLogs = '$baseUrl/admin/audit-logs';
  static const String adminApproveProvider =
      '$baseUrl/admin/logistics-providers';
}
