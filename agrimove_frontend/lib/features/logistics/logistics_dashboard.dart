import 'package:flutter/material.dart';
import '../../core/auth_service.dart';
import '../../core/constants.dart';
import '../../core/theme.dart';
import '../../models/logistics_provider.dart';
import '../../services/booking_service.dart';
import '../../services/driver_service.dart';
import '../../services/logistics_service.dart';
import '../../services/trip_service.dart';
import '../../services/vehicle_service.dart';
import '../../shared/empty_state.dart';
import 'vehicles_screen.dart';
import 'drivers_screen.dart';
import 'provider_requests_screen.dart';
import 'provider_bookings_screen.dart';

class LogisticsDashboard extends StatefulWidget {
  const LogisticsDashboard({super.key});

  @override
  State<LogisticsDashboard> createState() => _LogisticsDashboardState();
}

class _LogisticsDashboardState extends State<LogisticsDashboard> {
  int _currentIndex = 0;

  // Dashboard summary data
  String? _fullName;
  LogisticsProvider? _provider;
  bool _loading = true;
  String? _error;

  // Counts derived from API
  int _totalVehicles = 0;
  int _availableVehicles = 0;
  int _totalDrivers = 0;
  int _availableDrivers = 0;
  int _pendingBookings = 0;
  int _activeTrips = 0;
  int _completedTrips = 0;

  @override
  void initState() {
    super.initState();
    _loadDashboard();
  }

  Future<void> _loadDashboard() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      _fullName = await AuthService.getFullName();

      // Fetch all in parallel
      final results = await Future.wait([
        LogisticsService.getMyProvider(),
        VehicleService.listVehicles(limit: 100),
        DriverService.listDrivers(limit: 100),
        BookingService.listBookings(status: 'PENDING', limit: 100),
        TripService.listTrips(status: 'IN_PROGRESS', limit: 100),
        TripService.listTrips(status: 'DELIVERED', limit: 50),
      ]);

      if (!mounted) return;

      const endpoints = [
        'GET /logistics-providers/me',
        'GET /vehicles',
        'GET /drivers',
        'GET /bookings?status=PENDING',
        'GET /trips?status=IN_PROGRESS',
        'GET /trips?status=DELIVERED',
      ];
      final failedIndex = results.indexWhere((res) => res['ok'] != true);
      if (failedIndex >= 0) {
        final failedRes = results[failedIndex];
        final message = failedRes['message']?.toString();
        final statusCode = failedRes['statusCode'] as int?;

        // 403 from the vehicles/drivers endpoints means the provider profile
        // is not yet verified (or not found) — retrying will never succeed.
        // We confirm by checking the backend message so an unrelated role-based
        // 403 is not silently misclassified.
        final msg403 = message?.toLowerCase() ?? '';
        final isPendingVerification = statusCode == 403 &&
            (failedIndex == 1 || failedIndex == 2) && // vehicles or drivers
            (msg403.contains('verified') || msg403.contains('profile'));
        setState(() {
          _loading = false;
          _error = isPendingVerification
              ? 'pending_verification'
              : '${endpoints[failedIndex]}: ${message ?? 'Request failed.'}';
        });
        return;
      }

      _provider = LogisticsService.parseProvider(results[0]);
      final vehicles = VehicleService.parseList(results[1]);
      final drivers = DriverService.parseList(results[2]);

      _totalVehicles = _extractTotal(results[1], vehicles.length);
      _availableVehicles = vehicles.where((v) => v.isAvailable).length;
      _totalDrivers = _extractTotal(results[2], drivers.length);
      _availableDrivers = drivers.where((d) => d.isAvailable).length;

      if (_totalVehicles > vehicles.length) {
        final availableVehicles =
            await VehicleService.listVehicles(status: 'AVAILABLE', limit: 1);
        if (!mounted) return;
        if (availableVehicles['ok'] != true) {
          setState(() {
            _loading = false;
            _error = 'GET /vehicles?status=AVAILABLE: '
                '${availableVehicles['message']?.toString() ?? 'Request failed.'}';
          });
          return;
        }
        _availableVehicles = _extractTotal(availableVehicles, 0);
      }

      if (_totalDrivers > drivers.length) {
        final availableDrivers = await DriverService.listDrivers(
            availability: 'AVAILABLE', limit: 1);
        if (!mounted) return;
        if (availableDrivers['ok'] != true) {
          setState(() {
            _loading = false;
            _error = 'GET /drivers?availability=AVAILABLE: '
                '${availableDrivers['message']?.toString() ?? 'Request failed.'}';
          });
          return;
        }
        _availableDrivers = _extractTotal(availableDrivers, 0);
      }

      _pendingBookings = _extractTotal(results[3], 0);
      _activeTrips = _extractTotal(results[4], 0);
      _completedTrips = _extractTotal(results[5], 0);

      setState(() => _loading = false);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Dashboard load failed: $e';
      });
    }
  }

  int _extractTotal(Map<String, dynamic> response, int fallback) {
    final data = response['data'] as Map<String, dynamic>?;
    final pagination = data?['pagination'] as Map<String, dynamic>?;
    return (pagination?['totalRecords'] as num?)?.toInt() ??
        (data?['total'] as num?)?.toInt() ??
        fallback;
  }

  Future<void> _logout() async {
    await AuthService.logout();
    if (!mounted) return;
    Navigator.pushReplacementNamed(context, AppRoutes.login);
  }

  void _onBottomNavTap(int index) {
    setState(() => _currentIndex = index);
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

  // ── AppBar ──────────────────────────────────────────────────────────────────

  PreferredSizeWidget _buildAppBar() {
    return AppBar(
      automaticallyImplyLeading: false,
      backgroundColor: AppTheme.surface,
      elevation: 0,
      titleSpacing: 16,
      title: Row(
        children: [
          Container(
            width: 32,
            height: 32,
            decoration: BoxDecoration(
              color: const Color(0xFFEFF6FF),
              borderRadius: BorderRadius.circular(8),
            ),
            child: const Icon(Icons.local_shipping,
                size: 18, color: Color(0xFF2563EB)),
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
                _provider?.companyName ?? 'Logistics Provider',
                style: const TextStyle(
                    fontSize: 11, color: AppTheme.textSecondary),
              ),
            ],
          ),
        ],
      ),
      actions: [
        IconButton(
          icon:
              const Icon(Icons.logout_outlined, color: AppTheme.textSecondary),
          tooltip: 'Sign out',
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

  // ── Body — index-based navigation ───────────────────────────────────────────

  Widget _buildBody() {
    switch (_currentIndex) {
      case 1:
        return const ProviderRequestsScreen();
      case 2:
        return const VehiclesScreen();
      case 3:
        return const DriversScreen();
      case 4:
        return const ProviderBookingsScreen();
      default:
        return _buildDashboardHome();
    }
  }

  // ── Dashboard home ──────────────────────────────────────────────────────────

  Widget _buildDashboardHome() {
    if (_loading) {
      return const Center(
        child: CircularProgressIndicator(color: AppTheme.primary),
      );
    }
    if (_error != null) {
      if (_error == 'pending_verification') {
        return EmptyState(
          icon: Icons.verified_user_outlined,
          title: 'Account Pending Verification',
          subtitle: 'Your logistics provider profile is under review.\n'
              'You will be able to manage your fleet once an admin approves your account.',
          actionLabel: 'Refresh',
          onAction: _loadDashboard,
        );
      }
      return ErrorState(message: _error!, onRetry: _loadDashboard);
    }
    return RefreshIndicator(
      onRefresh: _loadDashboard,
      color: AppTheme.primary,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _buildWelcome(),
            const SizedBox(height: 20),
            _buildQuickActions(),
            const SizedBox(height: 24),
            _buildFleetSummary(),
            const SizedBox(height: 20),
            _buildOperationsSummary(),
            if (_provider != null) ...[
              const SizedBox(height: 20),
              _buildProviderCard(),
            ],
            const SizedBox(height: 16),
          ],
        ),
      ),
    );
  }

  // ── Welcome banner ──────────────────────────────────────────────────────────

  Widget _buildWelcome() {
    final name = _fullName?.isNotEmpty == true ? _fullName! : 'Provider';
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFF1D4ED8), Color(0xFF2563EB)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(
        children: [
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
                const Text(
                  'Manage your fleet, drivers, bookings\nand active deliveries from here.',
                  style: TextStyle(
                      fontSize: 13, color: Color(0xFFBFDBFE), height: 1.4),
                ),
              ],
            ),
          ),
          const SizedBox(width: 12),
          const Icon(Icons.local_shipping_outlined,
              size: 48, color: Color(0xFFBFDBFE)),
        ],
      ),
    );
  }

  // ── Quick actions ───────────────────────────────────────────────────────────

  Widget _buildQuickActions() {
    final actions = [
      _QuickAction('Requests', Icons.inbox_outlined, const Color(0xFF2563EB),
          () => setState(() => _currentIndex = 1)),
      _QuickAction('Vehicles', Icons.directions_car_outlined, AppTheme.primary,
          () => setState(() => _currentIndex = 2)),
      _QuickAction('Drivers', Icons.person_outline, const Color(0xFFF59E0B),
          () => setState(() => _currentIndex = 3)),
      _QuickAction('Bookings', Icons.book_outlined, const Color(0xFF7C3AED),
          () => setState(() => _currentIndex = 4)),
    ];
    return GridView.count(
      crossAxisCount: 4,
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      mainAxisSpacing: 10,
      crossAxisSpacing: 10,
      childAspectRatio: 0.85,
      children: actions.map((a) => _buildQuickActionCard(a)).toList(),
    );
  }

  Widget _buildQuickActionCard(_QuickAction a) {
    return GestureDetector(
      onTap: a.onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 6),
        decoration: BoxDecoration(
          color: AppTheme.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppTheme.border),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              width: 36,
              height: 36,
              decoration: BoxDecoration(
                color: a.color.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(a.icon, color: a.color, size: 20),
            ),
            const SizedBox(height: 6),
            Text(a.label,
                textAlign: TextAlign.center,
                style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w500,
                    color: AppTheme.textPrimary)),
          ],
        ),
      ),
    );
  }

  // ── Fleet summary ───────────────────────────────────────────────────────────

  Widget _buildFleetSummary() {
    return _buildSection('Fleet Overview', [
      _SummaryCard(
          label: 'Total Vehicles',
          count: _totalVehicles,
          icon: Icons.directions_car_outlined,
          color: const Color(0xFF2563EB),
          bg: const Color(0xFFEFF6FF)),
      _SummaryCard(
          label: 'Available',
          count: _availableVehicles,
          icon: Icons.check_circle_outline,
          color: AppTheme.primary,
          bg: AppTheme.primaryLight),
      _SummaryCard(
          label: 'Total Drivers',
          count: _totalDrivers,
          icon: Icons.person_outline,
          color: const Color(0xFFF59E0B),
          bg: const Color(0xFFFFFBEB)),
      _SummaryCard(
          label: 'Available',
          count: _availableDrivers,
          icon: Icons.person_pin_circle_outlined,
          color: const Color(0xFF10B981),
          bg: const Color(0xFFECFDF5)),
    ]);
  }

  // ── Operations summary ──────────────────────────────────────────────────────

  Widget _buildOperationsSummary() {
    return _buildSection('Operations', [
      _SummaryCard(
          label: 'Pending Bookings',
          count: _pendingBookings,
          icon: Icons.pending_outlined,
          color: const Color(0xFFF59E0B),
          bg: const Color(0xFFFFFBEB)),
      _SummaryCard(
          label: 'Active Trips',
          count: _activeTrips,
          icon: Icons.drive_eta_outlined,
          color: const Color(0xFF2563EB),
          bg: const Color(0xFFEFF6FF)),
      _SummaryCard(
          label: 'Completed',
          count: _completedTrips,
          icon: Icons.task_alt,
          color: AppTheme.primary,
          bg: AppTheme.primaryLight),
    ]);
  }

  Widget _buildSection(String title, List<_SummaryCard> cards) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title,
            style: const TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w600,
                color: AppTheme.textPrimary)),
        const SizedBox(height: 12),
        LayoutBuilder(builder: (ctx, constraints) {
          final cols = constraints.maxWidth > 480 ? 4 : 2;
          return GridView.count(
            crossAxisCount: cols,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 10,
            crossAxisSpacing: 10,
            childAspectRatio: 1.5,
            children: cards,
          );
        }),
      ],
    );
  }

  // ── Provider info card ──────────────────────────────────────────────────────

  Widget _buildProviderCard() {
    final p = _provider!;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.business_outlined,
                  size: 18, color: AppTheme.textSecondary),
              const SizedBox(width: 8),
              const Text('Business Profile',
                  style: TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: AppTheme.textPrimary)),
              const Spacer(),
              _VerificationBadge(p.verificationStatus),
            ],
          ),
          const SizedBox(height: 12),
          _InfoRow(Icons.store_outlined, p.companyName),
          _InfoRow(Icons.person_outline, p.ownerName),
          _InfoRow(Icons.email_outlined, p.contactEmail),
          _InfoRow(Icons.phone_outlined, p.contactPhone),
          if (p.serviceZones.isNotEmpty)
            _InfoRow(Icons.map_outlined, p.serviceZones.take(3).join(', ')),
        ],
      ),
    );
  }

  // ── Bottom navigation ───────────────────────────────────────────────────────

  Widget _buildBottomNav() {
    return NavigationBar(
      selectedIndex: _currentIndex,
      onDestinationSelected: _onBottomNavTap,
      backgroundColor: AppTheme.surface,
      indicatorColor: const Color(0xFFEFF6FF),
      destinations: const [
        NavigationDestination(
          icon: Icon(Icons.dashboard_outlined),
          selectedIcon: Icon(Icons.dashboard, color: Color(0xFF2563EB)),
          label: 'Dashboard',
        ),
        NavigationDestination(
          icon: Icon(Icons.inbox_outlined),
          selectedIcon: Icon(Icons.inbox, color: Color(0xFF2563EB)),
          label: 'Requests',
        ),
        NavigationDestination(
          icon: Icon(Icons.directions_car_outlined),
          selectedIcon: Icon(Icons.directions_car, color: Color(0xFF2563EB)),
          label: 'Fleet',
        ),
        NavigationDestination(
          icon: Icon(Icons.people_outline),
          selectedIcon: Icon(Icons.people, color: Color(0xFF2563EB)),
          label: 'Drivers',
        ),
        NavigationDestination(
          icon: Icon(Icons.book_outlined),
          selectedIcon: Icon(Icons.book, color: Color(0xFF2563EB)),
          label: 'Bookings',
        ),
      ],
    );
  }
}

// ── Supporting widgets ─────────────────────────────────────────────────────────

class _QuickAction {
  final String label;
  final IconData icon;
  final Color color;
  final VoidCallback onTap;
  const _QuickAction(this.label, this.icon, this.color, this.onTap);
}

class _SummaryCard extends StatelessWidget {
  final String label;
  final int count;
  final IconData icon;
  final Color color;
  final Color bg;
  const _SummaryCard({
    required this.label,
    required this.count,
    required this.icon,
    required this.color,
    required this.bg,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Row(
            children: [
              Container(
                width: 32,
                height: 32,
                decoration: BoxDecoration(
                    color: bg, borderRadius: BorderRadius.circular(8)),
                child: Icon(icon, color: color, size: 16),
              ),
              const Spacer(),
              Text('$count',
                  style: TextStyle(
                      fontSize: 22, fontWeight: FontWeight.bold, color: color)),
            ],
          ),
          const SizedBox(height: 6),
          Text(label,
              style:
                  const TextStyle(fontSize: 11, color: AppTheme.textSecondary)),
        ],
      ),
    );
  }
}

class _VerificationBadge extends StatelessWidget {
  final String status;
  const _VerificationBadge(this.status);

  @override
  Widget build(BuildContext context) {
    final (Color fg, Color bg, String label) = switch (status) {
      'VERIFIED' => (AppTheme.primary, AppTheme.primaryLight, 'Verified'),
      'PENDING' => (
          const Color(0xFFF59E0B),
          const Color(0xFFFFFBEB),
          'Pending'
        ),
      'REJECTED' => (AppTheme.error, const Color(0xFFFEF2F2), 'Rejected'),
      'SUSPENDED' => (
          const Color(0xFF6B7280),
          const Color(0xFFF3F4F6),
          'Suspended'
        ),
      _ => (const Color(0xFF6B7280), const Color(0xFFF3F4F6), status),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration:
          BoxDecoration(color: bg, borderRadius: BorderRadius.circular(20)),
      child: Text(label,
          style:
              TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: fg)),
    );
  }
}

class _InfoRow extends StatelessWidget {
  final IconData icon;
  final String value;
  const _InfoRow(this.icon, this.value);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(
        children: [
          Icon(icon, size: 14, color: AppTheme.textSecondary),
          const SizedBox(width: 8),
          Expanded(
            child: Text(value,
                style:
                    const TextStyle(fontSize: 13, color: AppTheme.textPrimary)),
          ),
        ],
      ),
    );
  }
}
