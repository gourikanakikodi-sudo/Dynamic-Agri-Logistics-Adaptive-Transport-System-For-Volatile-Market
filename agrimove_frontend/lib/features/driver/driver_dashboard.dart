import 'package:flutter/material.dart';
import '../../core/auth_service.dart';
import '../../core/constants.dart';
import '../../core/theme.dart';
import '../../models/driver.dart';
import '../../models/trip.dart';
import '../../services/driver_service.dart';
import '../../services/trip_service.dart';
import '../../shared/empty_state.dart';
import 'driver_trips_screen.dart';
import 'driver_profile_screen.dart';
import 'driver_trip_detail_screen.dart';

class DriverDashboard extends StatefulWidget {
  const DriverDashboard({super.key});

  @override
  State<DriverDashboard> createState() => _DriverDashboardState();
}

class _DriverDashboardState extends State<DriverDashboard> {
  int _currentIndex = 0;

  // Dashboard data
  Driver? _profile;
  Trip? _currentTrip;
  List<Trip> _activeTrips = [];
  int _completedCount = 0;
  bool _loading = true;
  String? _error;
  String? _fullName;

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

      final results = await Future.wait([
        DriverService.getMyProfile(),
        TripService.listTrips(limit: 50),
        TripService.listTrips(status: 'DELIVERED', limit: 50),
      ]);

      if (!mounted) return;

      const endpoints = [
        'GET /drivers/me',
        'GET /trips',
        'GET /trips?status=DELIVERED',
      ];
      final failedIndex = results.indexWhere((res) => res['ok'] != true);
      if (failedIndex >= 0) {
        final message = results[failedIndex]['message']?.toString();
        setState(() {
          _loading = false;
          _error = '${endpoints[failedIndex]}: ${message ?? 'Request failed.'}';
        });
        return;
      }

      // Profile
      final profileRes = results[0];
      final data = profileRes['data'] as Map<String, dynamic>?;
      final raw = data?['driver'] ?? data;
      if (raw != null) {
        _profile = Driver.fromJson(raw as Map<String, dynamic>);
      }

      // Active trips
      final activeTrips = TripService.parseList(results[1]);
      _activeTrips = activeTrips.where((t) => t.isActive).toList();

      // Current trip = the one furthest along in lifecycle
      if (_activeTrips.isNotEmpty) {
        const order = ['IN_PROGRESS', 'ACCEPTED', 'ASSIGNED'];
        Trip? found;
        for (final s in order) {
          found = _activeTrips.firstWhere(
            (t) => t.status == s,
            orElse: () => _activeTrips.first,
          );
          if (found.status == s) break;
        }
        _currentTrip = found;
      } else {
        _currentTrip = null;
      }

      // Completed count from pagination total
      final completedData = results[2]['data'] as Map<String, dynamic>?;
      _completedCount =
          (completedData?['pagination']?['totalRecords'] as num?)?.toInt() ??
              TripService.parseList(results[2]).length;

      setState(() => _loading = false);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Dashboard load failed: $e';
      });
    }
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
      title: Row(children: [
        Container(
          width: 32,
          height: 32,
          decoration: BoxDecoration(
            color: const Color(0xFFFFFBEB),
            borderRadius: BorderRadius.circular(8),
          ),
          child: const Icon(Icons.drive_eta,
              size: 18, color: AppTheme.driverColor),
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
              _profile?.fullName ?? 'Driver App',
              style:
                  const TextStyle(fontSize: 11, color: AppTheme.textSecondary),
            ),
          ],
        ),
      ]),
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
        return const DriverTripsScreen();
      case 2:
        return DriverProfileScreen(profile: _profile);
      default:
        return _buildHomeTab();
    }
  }

  // ── Home tab ────────────────────────────────────────────────────────────────

  Widget _buildHomeTab() {
    if (_loading) {
      return const Center(
          child: CircularProgressIndicator(color: AppTheme.driverColor));
    }
    if (_error != null) {
      return ErrorState(message: _error!, onRetry: _loadDashboard);
    }
    return RefreshIndicator(
      onRefresh: _loadDashboard,
      color: AppTheme.driverColor,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          _buildWelcome(),
          const SizedBox(height: 20),
          _buildAvailabilityCard(),
          const SizedBox(height: 20),
          _buildSummaryRow(),
          const SizedBox(height: 24),
          if (_currentTrip != null) ...[
            _buildCurrentTripCard(),
            const SizedBox(height: 24),
          ],
          _buildAssignedTripsSection(),
          const SizedBox(height: 16),
        ]),
      ),
    );
  }

  // ── Welcome ─────────────────────────────────────────────────────────────────

  Widget _buildWelcome() {
    final name = _fullName?.isNotEmpty == true ? _fullName! : 'Driver';
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFFF59E0B), Color(0xFFFBBF24)],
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
              const Text(
                  'Your assigned deliveries and trip\nstatus are shown below.',
                  style: TextStyle(
                      fontSize: 13, color: Color(0xFFFEF3C7), height: 1.4)),
            ],
          ),
        ),
        const SizedBox(width: 12),
        const Icon(Icons.local_shipping_outlined,
            size: 48, color: Color(0xFFFEF3C7)),
      ]),
    );
  }

  // ── Availability card ────────────────────────────────────────────────────────

  Widget _buildAvailabilityCard() {
    if (_profile == null) return const SizedBox.shrink();
    final avail = _profile!.availability;
    final (Color c, Color bg, IconData icon) = switch (avail) {
      'AVAILABLE' => (
          const Color(0xFF16A34A),
          AppTheme.primaryLight,
          Icons.check_circle_outline
        ),
      'ON_TRIP' => (
          const Color(0xFF2563EB),
          const Color(0xFFEFF6FF),
          Icons.directions_car_outlined
        ),
      'OFF_DUTY' => (
          const Color(0xFF6B7280),
          const Color(0xFFF3F4F6),
          Icons.bedtime_outlined
        ),
      'ON_LEAVE' => (
          const Color(0xFF7C3AED),
          const Color(0xFFF5F3FF),
          Icons.event_busy_outlined
        ),
      _ => (AppTheme.textSecondary, AppTheme.background, Icons.help_outline),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: c.withValues(alpha: 0.3)),
      ),
      child: Row(children: [
        Icon(icon, color: c, size: 20),
        const SizedBox(width: 10),
        Expanded(
          child: Text(
            'Status: ${DriverAvailability.label(avail)}',
            style:
                TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: c),
          ),
        ),
        TextButton(
          onPressed: () => setState(() => _currentIndex = 2),
          child: const Text('Change',
              style: TextStyle(color: AppTheme.driverColor, fontSize: 12)),
        ),
      ]),
    );
  }

  // ── Summary row ──────────────────────────────────────────────────────────────

  Widget _buildSummaryRow() {
    final cards = [
      (
        label: 'Active Trips',
        count: _activeTrips.length,
        icon: Icons.drive_eta_outlined,
        color: AppTheme.driverColor,
        bg: const Color(0xFFFFFBEB),
      ),
      (
        label: 'Completed',
        count: _completedCount,
        icon: Icons.task_alt,
        color: const Color(0xFF16A34A),
        bg: AppTheme.primaryLight,
      ),
      (
        label: 'Total Trips',
        count: _profile?.totalTrips ?? 0,
        icon: Icons.local_shipping_outlined,
        color: const Color(0xFF2563EB),
        bg: const Color(0xFFEFF6FF),
      ),
    ];
    return LayoutBuilder(builder: (ctx, constraints) {
      final isWide = constraints.maxWidth > 480;
      if (isWide) {
        return Row(
          children: cards.indexed
              .map((e) => Expanded(
                    child: Padding(
                      padding: EdgeInsets.only(
                          right: e.$1 < cards.length - 1 ? 10 : 0),
                      child: _StatCard(
                          label: e.$2.label,
                          count: e.$2.count,
                          icon: e.$2.icon,
                          color: e.$2.color,
                          bg: e.$2.bg),
                    ),
                  ))
              .toList(),
        );
      }
      return Column(
        children: cards
            .map((c) => Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: _StatCard(
                      label: c.label,
                      count: c.count,
                      icon: c.icon,
                      color: c.color,
                      bg: c.bg),
                ))
            .toList(),
      );
    });
  }

  // ── Current trip card ────────────────────────────────────────────────────────

  Widget _buildCurrentTripCard() {
    final t = _currentTrip!;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      const Text('Current Trip',
          style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w600,
              color: AppTheme.textPrimary)),
      const SizedBox(height: 10),
      GestureDetector(
        onTap: () => Navigator.push(
                context,
                MaterialPageRoute(
                    builder: (_) => DriverTripDetailScreen(tripId: t.id)))
            .then((_) => _loadDashboard()),
        child: Container(
          width: double.infinity,
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: AppTheme.surface,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
                color: AppTheme.driverColor.withValues(alpha: 0.4), width: 1.5),
          ),
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: const Color(0xFFFFFBEB),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: const Icon(Icons.drive_eta,
                    size: 18, color: AppTheme.driverColor),
              ),
              const SizedBox(width: 10),
              Expanded(
                  child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    t.cropName != null
                        ? '${t.cropName} — ${t.quantityTonnes?.toStringAsFixed(1) ?? ''} T'
                        : 'Trip #${t.id.substring(0, 8)}',
                    style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                        color: AppTheme.textPrimary),
                  ),
                  Text(t.vehicleType?.replaceAll('_', ' ') ?? '',
                      style: const TextStyle(
                          fontSize: 12, color: AppTheme.textSecondary)),
                ],
              )),
              _StatusPill(t.status),
            ]),
            if (t.registrationNumber != null) ...[
              const SizedBox(height: 8),
              Row(children: [
                const Icon(Icons.credit_card_outlined,
                    size: 13, color: AppTheme.textSecondary),
                const SizedBox(width: 6),
                Text(t.registrationNumber!,
                    style: const TextStyle(
                        fontSize: 12, color: AppTheme.textSecondary)),
              ]),
            ],
            const SizedBox(height: 10),
            const Row(children: [
              Spacer(),
              Icon(Icons.arrow_forward_ios, size: 13, color: AppTheme.primary),
              SizedBox(width: 4),
              Text('View Details',
                  style: TextStyle(
                      fontSize: 12,
                      color: AppTheme.primary,
                      fontWeight: FontWeight.w500)),
            ]),
          ]),
        ),
      ),
    ]);
  }

  // ── Assigned trips section ───────────────────────────────────────────────────

  Widget _buildAssignedTripsSection() {
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
        const Text('All Active Trips',
            style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w600,
                color: AppTheme.textPrimary)),
        TextButton(
          onPressed: () => setState(() => _currentIndex = 1),
          child: const Text('View all',
              style: TextStyle(color: AppTheme.driverColor, fontSize: 13)),
        ),
      ]),
      const SizedBox(height: 8),
      if (_activeTrips.isEmpty)
        _emptyCard(
          Icons.drive_eta_outlined,
          'No active trips',
          'You have no active assignments right now.',
        )
      else
        ..._activeTrips.take(3).map((t) => Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: _TripListTile(
                trip: t,
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(
                      builder: (_) => DriverTripDetailScreen(tripId: t.id)),
                ).then((_) => _loadDashboard()),
              ),
            )),
    ]);
  }

  Widget _emptyCard(IconData icon, String title, String subtitle) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(vertical: 32, horizontal: 20),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(children: [
        Icon(icon, size: 36, color: AppTheme.textHint),
        const SizedBox(height: 10),
        Text(title,
            style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w600,
                color: AppTheme.textPrimary)),
        const SizedBox(height: 4),
        Text(subtitle,
            textAlign: TextAlign.center,
            style:
                const TextStyle(fontSize: 12, color: AppTheme.textSecondary)),
      ]),
    );
  }

  // ── Bottom nav ───────────────────────────────────────────────────────────────

  Widget _buildBottomNav() {
    return NavigationBar(
      selectedIndex: _currentIndex,
      onDestinationSelected: _onBottomNavTap,
      backgroundColor: AppTheme.surface,
      indicatorColor: const Color(0xFFFFFBEB),
      destinations: const [
        NavigationDestination(
          icon: Icon(Icons.dashboard_outlined),
          selectedIcon: Icon(Icons.dashboard, color: AppTheme.driverColor),
          label: 'Dashboard',
        ),
        NavigationDestination(
          icon: Icon(Icons.route_outlined),
          selectedIcon: Icon(Icons.route, color: AppTheme.driverColor),
          label: 'Trips',
        ),
        NavigationDestination(
          icon: Icon(Icons.person_outline),
          selectedIcon: Icon(Icons.person, color: AppTheme.driverColor),
          label: 'Profile',
        ),
      ],
    );
  }
}

// ── Supporting widgets ─────────────────────────────────────────────────────────

class _StatCard extends StatelessWidget {
  final String label;
  final int count;
  final IconData icon;
  final Color color;
  final Color bg;
  const _StatCard(
      {required this.label,
      required this.count,
      required this.icon,
      required this.color,
      required this.bg});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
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
        ]),
        const SizedBox(height: 6),
        Text(label,
            style:
                const TextStyle(fontSize: 11, color: AppTheme.textSecondary)),
      ]),
    );
  }
}

class _StatusPill extends StatelessWidget {
  final String status;
  const _StatusPill(this.status);

  @override
  Widget build(BuildContext context) {
    final (Color fg, Color bg) = switch (status.toUpperCase()) {
      'ASSIGNED' => (const Color(0xFFF59E0B), const Color(0xFFFFFBEB)),
      'ACCEPTED' => (const Color(0xFF16A34A), AppTheme.primaryLight),
      'IN_PROGRESS' => (const Color(0xFF2563EB), const Color(0xFFEFF6FF)),
      'DELIVERED' => (const Color(0xFF16A34A), AppTheme.primaryLight),
      'CANCELLED' => (AppTheme.error, const Color(0xFFFEF2F2)),
      _ => (AppTheme.textSecondary, AppTheme.background),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration:
          BoxDecoration(color: bg, borderRadius: BorderRadius.circular(20)),
      child: Text(
        status
            .replaceAll('_', ' ')
            .split(' ')
            .map((w) =>
                w.isEmpty ? '' : '${w[0]}${w.substring(1).toLowerCase()}')
            .join(' '),
        style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: fg),
      ),
    );
  }
}

class _TripListTile extends StatelessWidget {
  final Trip trip;
  final VoidCallback onTap;
  const _TripListTile({required this.trip, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(10),
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: AppTheme.surface,
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: AppTheme.border),
        ),
        child: Row(children: [
          Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(
              color: const Color(0xFFFFFBEB),
              borderRadius: BorderRadius.circular(8),
            ),
            child: const Icon(Icons.local_shipping_outlined,
                size: 18, color: AppTheme.driverColor),
          ),
          const SizedBox(width: 10),
          Expanded(
              child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                trip.cropName != null
                    ? '${trip.cropName} (${trip.quantityTonnes?.toStringAsFixed(1) ?? '?'} T)'
                    : trip.vehicleType?.replaceAll('_', ' ') ??
                        'Trip #${trip.id.substring(0, 8)}',
                style: const TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w500,
                    color: AppTheme.textPrimary),
                overflow: TextOverflow.ellipsis,
              ),
              const SizedBox(height: 2),
              Text(
                _fmt(trip.createdAt),
                style: const TextStyle(
                    fontSize: 11, color: AppTheme.textSecondary),
              ),
            ],
          )),
          _StatusPill(trip.status),
          const SizedBox(width: 6),
          const Icon(Icons.arrow_forward_ios,
              size: 12, color: AppTheme.textHint),
        ]),
      ),
    );
  }

  String _fmt(DateTime dt) => '${dt.day.toString().padLeft(2, '0')}/'
      '${dt.month.toString().padLeft(2, '0')}/'
      '${dt.year}';
}
