import 'package:flutter/material.dart';
import 'core/auth_service.dart';
import 'core/constants.dart';
import 'core/nav_service.dart';
import 'core/theme.dart';
import 'features/auth/auth_screen.dart';
import 'features/auth/register_screen.dart';
import 'features/auth/verify_email_screen.dart';
import 'features/farmer/farmer_dashboard.dart';
import 'features/buyer/buyer_dashboard.dart';
import 'features/agent/agent_dashboard.dart';
import 'features/logistics/logistics_dashboard.dart';
import 'features/driver/driver_dashboard.dart';
import 'features/admin/admin_dashboard.dart';

void main() {
  runApp(const AgriMoveApp());
}

class AgriMoveApp extends StatelessWidget {
  const AgriMoveApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: AppConstants.appName,
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light,
      navigatorKey: NavService.navigatorKey, // global key for force-logout
      // Start at login; SplashRouter checks stored token for auto-login
      home: const SplashRouter(),
      routes: {
        AppRoutes.login: (_) => const AuthScreen(),
        AppRoutes.register: (_) => const RegisterScreen(),
        AppRoutes.farmer: (_) => const FarmerDashboard(),
        AppRoutes.buyer: (_) => const BuyerDashboard(),
        AppRoutes.agent: (_) => const AgentDashboard(),
        AppRoutes.logisticsProvider: (_) => const LogisticsDashboard(),
        AppRoutes.driver: (_) => const DriverDashboard(),
        AppRoutes.admin: (_) => const AdminDashboard(),
      },
      onGenerateRoute: (settings) {
        if (settings.name == AppRoutes.verifyEmail) {
          final email = (settings.arguments as String?) ?? '';
          return MaterialPageRoute(
            settings: settings,
            builder: (_) => VerifyEmailScreen(email: email),
          );
        }
        return null; // fall through to routes table
      },
    );
  }
}

/// Checks for a stored access token on startup.
/// If found, routes to the saved role dashboard (skips login).
/// If not found, shows the login screen.
class SplashRouter extends StatefulWidget {
  const SplashRouter({super.key});

  @override
  State<SplashRouter> createState() => _SplashRouterState();
}

class _SplashRouterState extends State<SplashRouter> {
  @override
  void initState() {
    super.initState();
    _checkSession();
  }

  Future<void> _checkSession() async {
    final loggedIn = await AuthService.isLoggedIn();
    if (!mounted) return;

    // Capture navigator before the second async call to avoid BuildContext-across-async-gap warning
    final navigator = Navigator.of(context);

    if (loggedIn) {
      final rawRole = await AuthService.getRole() ?? '';
      final route = _roleToRoute(rawRole);
      navigator.pushReplacementNamed(route);
    } else {
      navigator.pushReplacementNamed(AppRoutes.login);
    }
  }

  // Mirrors _roleToRoute in auth_service.dart
  String _roleToRoute(String backendRole) {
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

  @override
  Widget build(BuildContext context) {
    // Neutral splash while checking storage
    return const Scaffold(
      backgroundColor: AppTheme.primaryLight,
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.agriculture, size: 60, color: AppTheme.primary),
            SizedBox(height: 16),
            CircularProgressIndicator(color: AppTheme.primary, strokeWidth: 2),
          ],
        ),
      ),
    );
  }
}
