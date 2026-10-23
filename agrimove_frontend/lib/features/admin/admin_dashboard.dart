import 'package:flutter/material.dart';
import '../../core/auth_service.dart';
import '../../core/constants.dart';
import '../../core/theme.dart';
import '../../services/admin_service.dart';
import '../../shared/empty_state.dart';
import 'admin_users_screen.dart';
import 'admin_providers_screen.dart';
import 'admin_drivers_screen.dart';
import 'admin_vehicles_screen.dart';
import 'admin_requests_screen.dart';
import 'admin_bookings_screen.dart';
import 'admin_trips_screen.dart';
import 'admin_crops_screen.dart';
import 'admin_audit_screen.dart';

class AdminDashboard extends StatefulWidget {
  const AdminDashboard({super.key});

  @override
  State<AdminDashboard> createState() => _AdminDashboardState();
}

class _AdminDashboardState extends State<AdminDashboard> {
  int _tab = 0;

  // Dashboard stats
  bool _loading = true;
  String? _error;
  String? _fullName;
  String? _role;

  int _totalUsers = 0;
  int _totalFarmers = 0;
  int _totalProviders = 0;
  int _totalDrivers = 0;
  int _totalVehicles = 0;
  int _openRequests = 0;
  int _activeTrips = 0;
  int _completedTrips = 0;
  int _pendingProviders = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      _fullName = await AuthService.getFullName();
      _role = await AuthService.getRole();

      final res = await AdminService.getAnalyticsSummary();

      if (!mounted) return;

      if (res['ok'] != true) {
        setState(() {
          _loading = false;
          _error = res['message']?.toString() ?? 'Failed to load dashboard.';
        });
        return;
      }

      final summary = (res['data'] as Map<String, dynamic>?)?['summary']
              as Map<String, dynamic>? ??
          {};
      final users = summary['users'] as Map<String, dynamic>? ?? {};
      final operations = summary['operations'] as Map<String, dynamic>? ?? {};
      final byRole = users['byRole'] as Map<String, dynamic>? ?? {};
      final byVerification =
          operations['providersByVerification'] as Map<String, dynamic>? ?? {};
      final vehiclesByStatus =
          operations['vehiclesByStatus'] as Map<String, dynamic>? ?? {};
      final requestsByStatus =
          operations['transportRequestsByStatus'] as Map<String, dynamic>? ??
              {};
      final tripsByStatus =
          operations['tripsByStatus'] as Map<String, dynamic>? ?? {};

      setState(() {
        _totalUsers = byRole.values
            .fold<int>(0, (sum, v) => sum + ((v as num?)?.toInt() ?? 0));
        _totalFarmers = (byRole['FARMER'] as num?)?.toInt() ?? 0;
        _totalProviders = (byRole['LOGISTICS_PROVIDER'] as num?)?.toInt() ?? 0;
        _totalDrivers = (byRole['DRIVER'] as num?)?.toInt() ?? 0;
        _totalVehicles = vehiclesByStatus.values
            .fold<int>(0, (sum, v) => sum + ((v as num?)?.toInt() ?? 0));
        _openRequests = (requestsByStatus['OPEN'] as num?)?.toInt() ?? 0;
        _activeTrips = (tripsByStatus['IN_PROGRESS'] as num?)?.toInt() ?? 0;
        _completedTrips = (tripsByStatus['DELIVERED'] as num?)?.toInt() ?? 0;
        _pendingProviders = (byVerification['PENDING'] as num?)?.toInt() ?? 0;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Failed to load dashboard.';
      });
    }
  }

  Future<void> _logout() async {
    await AuthService.logout();
    if (!mounted) return;
    Navigator.pushReplacementNamed(context, AppRoutes.login);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      appBar: _buildAppBar(),
      body: _buildBody(),
      bottomNavigationBar: _buildBottomNav(),
    );
  }

  PreferredSizeWidget _buildAppBar() {
    return AppBar(
      automaticallyImplyLeading: false,
      backgroundColor: AppTheme.surface,
      elevation: 0,
      titleSpacing: 16,
      title: Row(children: [
        Container(
          width: 32,
          height: 32,
          decoration: BoxDecoration(
            color: const Color(0xFFF5F3FF),
            borderRadius: BorderRadius.circular(8),
          ),
          child: const Icon(Icons.admin_panel_settings_outlined,
              size: 18, color: AppTheme.adminColor),
        ),
        const SizedBox(width: 10),
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text(AppConstants.appName,
                style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.primaryDark)),
            Text(
              _role == 'SUPER_ADMIN' ? 'Super Admin' : 'Admin Console',
              style:
                  const TextStyle(fontSize: 11, color: AppTheme.textSecondary),
            ),
          ],
        ),
      ]),
      actions: [
        if (_role == 'SUPER_ADMIN')
          Container(
            margin: const EdgeInsets.symmetric(vertical: 10, horizontal: 4),
            padding: const EdgeInsets.symmetric(horizontal: 8),
            decoration: BoxDecoration(
              color: const Color(0xFFF5F3FF),
              borderRadius: BorderRadius.circular(6),
            ),
            child: const Center(
              child: Text('SUPER',
                  style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w700,
                      color: AppTheme.adminColor)),
            ),
          ),
        IconButton(
          icon:
              const Icon(Icons.logout_outlined, color: AppTheme.textSecondary),
          onPressed: _logout,
        ),
        const SizedBox(width: 4),
      ],
      bottom: const PreferredSize(
        preferredSize: Size.fromHeight(1),
        child: Divider(height: 1, color: AppTheme.border),
      ),
    );
  }

  Widget _buildBody() {
    switch (_tab) {
      case 1:
        return const AdminUsersScreen();
      case 2:
        return const AdminProvidersScreen();
      case 3:
        return const AdminDriversScreen();
      case 4:
        return const AdminVehiclesScreen();
      case 5:
        return const AdminRequestsScreen();
      case 6:
        return const AdminBookingsScreen();
      case 7:
        return const AdminTripsScreen();
      case 8:
        return const AdminCropsScreen();
      case 9:
        return const AdminAuditScreen();
      default:
        return _buildHomeTab();
    }
  }

  Widget _buildHomeTab() {
    if (_loading) {
      return const Center(
          child: CircularProgressIndicator(color: AppTheme.adminColor));
    }
    if (_error != null) {
      return ErrorState(message: _error!, onRetry: _load);
    }
    return RefreshIndicator(
      onRefresh: _load,
      color: AppTheme.adminColor,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _buildWelcome(),
            const SizedBox(height: 20),
            if (_pendingProviders > 0) ...[
              _buildAlert(),
              const SizedBox(height: 16),
            ],
            _buildSection('Platform Users', [
              _Stat('Total Users', _totalUsers, Icons.people_outline,
                  AppTheme.adminColor, const Color(0xFFF5F3FF)),
              _Stat('Farmers', _totalFarmers, Icons.grass_outlined,
                  AppTheme.primary, AppTheme.primaryLight),
              _Stat('Providers', _totalProviders, Icons.local_shipping_outlined,
                  const Color(0xFF2563EB), const Color(0xFFEFF6FF)),
              _Stat('Drivers', _totalDrivers, Icons.drive_eta_outlined,
                  AppTheme.driverColor, const Color(0xFFFFFBEB)),
              _Stat('Vehicles', _totalVehicles, Icons.directions_car_outlined,
                  const Color(0xFF10B981), const Color(0xFFECFDF5)),
            ]),
            const SizedBox(height: 20),
            _buildSection('Operations', [
              _Stat('Open Requests', _openRequests, Icons.inbox_outlined,
                  const Color(0xFF2563EB), const Color(0xFFEFF6FF)),
              _Stat('Active Trips', _activeTrips, Icons.route_outlined,
                  AppTheme.driverColor, const Color(0xFFFFFBEB)),
              _Stat('Completed Trips', _completedTrips, Icons.task_alt,
                  AppTheme.primary, AppTheme.primaryLight),
            ]),
            const SizedBox(height: 20),
            _buildQuickActions(),
            const SizedBox(height: 16),
          ],
        ),
      ),
    );
  }

  Widget _buildWelcome() {
    final name = _fullName?.isNotEmpty == true ? _fullName! : 'Admin';
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFF6D28D9), Color(0xFF7C3AED)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(children: [
        Expanded(
            child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Welcome, $name 👋',
                style: const TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.bold,
                    color: Colors.white)),
            const SizedBox(height: 6),
            const Text('Platform overview and management console.',
                style: TextStyle(
                    fontSize: 13, color: Color(0xFFEDE9FE), height: 1.4)),
          ],
        )),
        const SizedBox(width: 12),
        const Icon(Icons.admin_panel_settings_outlined,
            size: 48, color: Color(0xFFEDE9FE)),
      ]),
    );
  }

  Widget _buildAlert() {
    return GestureDetector(
      onTap: () => setState(() => _tab = 2),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: const Color(0xFFFFFBEB),
          borderRadius: BorderRadius.circular(10),
          border:
              Border.all(color: AppTheme.driverColor.withValues(alpha: 0.4)),
        ),
        child: Row(children: [
          const Icon(Icons.warning_amber_rounded,
              color: AppTheme.driverColor, size: 20),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              '$_pendingProviders logistics provider(s) awaiting verification.',
              style: const TextStyle(
                  fontSize: 13,
                  color: Color(0xFF92400E),
                  fontWeight: FontWeight.w500),
            ),
          ),
          const Icon(Icons.arrow_forward_ios,
              size: 13, color: AppTheme.driverColor),
        ]),
      ),
    );
  }

  Widget _buildSection(String title, List<_Stat> stats) {
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(title,
          style: const TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w600,
              color: AppTheme.textPrimary)),
      const SizedBox(height: 10),
      LayoutBuilder(builder: (ctx, box) {
        final cols = box.maxWidth > 600
            ? 3
            : box.maxWidth > 400
                ? 2
                : 2;
        return GridView.count(
          crossAxisCount: cols,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 10,
          crossAxisSpacing: 10,
          childAspectRatio: 1.7,
          children: stats.map((s) => _StatCard(s)).toList(),
        );
      }),
    ]);
  }

  Widget _buildQuickActions() {
    final actions = [
      (label: 'Users', icon: Icons.people_outline, tab: 1),
      (label: 'Providers', icon: Icons.local_shipping_outlined, tab: 2),
      (label: 'Drivers', icon: Icons.drive_eta_outlined, tab: 3),
      (label: 'Vehicles', icon: Icons.directions_car_outlined, tab: 4),
      (label: 'Requests', icon: Icons.inbox_outlined, tab: 5),
      (label: 'Bookings', icon: Icons.book_outlined, tab: 6),
      (label: 'Trips', icon: Icons.route_outlined, tab: 7),
      (label: 'Crops', icon: Icons.grass_outlined, tab: 8),
      (label: 'Audit Log', icon: Icons.history_edu_outlined, tab: 9),
    ];
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      const Text('Quick Navigation',
          style: TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w600,
              color: AppTheme.textPrimary)),
      const SizedBox(height: 10),
      GridView.count(
        crossAxisCount: 3,
        shrinkWrap: true,
        physics: const NeverScrollableScrollPhysics(),
        mainAxisSpacing: 8,
        crossAxisSpacing: 8,
        childAspectRatio: 1.4,
        children: actions
            .map((a) => GestureDetector(
                  onTap: () => setState(() => _tab = a.tab),
                  child: Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: AppTheme.surface,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: AppTheme.border),
                    ),
                    child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(a.icon, size: 22, color: AppTheme.adminColor),
                          const SizedBox(height: 6),
                          Text(a.label,
                              textAlign: TextAlign.center,
                              style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w500,
                                  color: AppTheme.textPrimary)),
                        ]),
                  ),
                ))
            .toList(),
      ),
    ]);
  }

  Widget _buildBottomNav() {
    return NavigationBar(
      selectedIndex: _tab,
      onDestinationSelected: (i) => setState(() => _tab = i),
      backgroundColor: AppTheme.surface,
      indicatorColor: const Color(0xFFF5F3FF),
      labelBehavior: NavigationDestinationLabelBehavior.alwaysHide,
      destinations: const [
        NavigationDestination(
            icon: Icon(Icons.dashboard_outlined),
            selectedIcon: Icon(Icons.dashboard, color: AppTheme.adminColor),
            label: 'Dashboard'),
        NavigationDestination(
            icon: Icon(Icons.people_outline),
            selectedIcon: Icon(Icons.people, color: AppTheme.adminColor),
            label: 'Users'),
        NavigationDestination(
            icon: Icon(Icons.local_shipping_outlined),
            selectedIcon:
                Icon(Icons.local_shipping, color: AppTheme.adminColor),
            label: 'Providers'),
        NavigationDestination(
            icon: Icon(Icons.drive_eta_outlined),
            selectedIcon: Icon(Icons.drive_eta, color: AppTheme.adminColor),
            label: 'Drivers'),
        NavigationDestination(
            icon: Icon(Icons.directions_car_outlined),
            selectedIcon:
                Icon(Icons.directions_car, color: AppTheme.adminColor),
            label: 'Vehicles'),
        NavigationDestination(
            icon: Icon(Icons.inbox_outlined),
            selectedIcon: Icon(Icons.inbox, color: AppTheme.adminColor),
            label: 'Requests'),
        NavigationDestination(
            icon: Icon(Icons.book_outlined),
            selectedIcon: Icon(Icons.book, color: AppTheme.adminColor),
            label: 'Bookings'),
        NavigationDestination(
            icon: Icon(Icons.route_outlined),
            selectedIcon: Icon(Icons.route, color: AppTheme.adminColor),
            label: 'Trips'),
        NavigationDestination(
            icon: Icon(Icons.grass_outlined),
            selectedIcon: Icon(Icons.grass, color: AppTheme.adminColor),
            label: 'Crops'),
        NavigationDestination(
            icon: Icon(Icons.history_edu_outlined),
            selectedIcon: Icon(Icons.history_edu, color: AppTheme.adminColor),
            label: 'Audit'),
      ],
    );
  }
}

// ── Supporting widgets ─────────────────────────────────────────────────────────

class _Stat {
  final String label;
  final int count;
  final IconData icon;
  final Color color;
  final Color bg;
  const _Stat(this.label, this.count, this.icon, this.color, this.bg);
}

class _StatCard extends StatelessWidget {
  final _Stat s;
  // ignore: unused_element_parameter
  const _StatCard(this.s, {super.key});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Container(
            width: 30,
            height: 30,
            decoration: BoxDecoration(
                color: s.bg, borderRadius: BorderRadius.circular(7)),
            child: Icon(s.icon, color: s.color, size: 15),
          ),
          const Spacer(),
          Text('${s.count}',
              style: TextStyle(
                  fontSize: 20, fontWeight: FontWeight.bold, color: s.color)),
        ]),
        const SizedBox(height: 6),
        Text(s.label,
            style:
                const TextStyle(fontSize: 10, color: AppTheme.textSecondary)),
      ]),
    );
  }
}
