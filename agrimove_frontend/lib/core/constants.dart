class AppConstants {
  static const String appName = 'AgriMove AI';
  static const String appTagline =
      'Smart Agricultural Transport & Supply Chain';
  static const String appVersion = '1.0.0';
}

/// Backend role values exactly as returned by POST /api/v1/auth/login
/// Source: agrimove-backend/src/constants/roles.constants.js
class UserRole {
  static const String superAdmin = 'SUPER_ADMIN';
  static const String admin = 'ADMIN';
  static const String farmer = 'FARMER';
  static const String buyer = 'BUYER';
  static const String agent = 'AGENT';
  static const String logisticsProvider = 'LOGISTICS_PROVIDER';
  static const String driver = 'DRIVER';
}

/// Dashboard route names — one per distinct UI experience.
class AppRoutes {
  static const String login = '/login';
  static const String register = '/register';
  static const String verifyEmail = '/verify-email';
  static const String farmer = '/farmer';
  static const String buyer = '/buyer';
  static const String agent = '/agent';
  static const String logisticsProvider = '/logistics';
  static const String driver = '/driver';
  static const String admin = '/admin';
}
