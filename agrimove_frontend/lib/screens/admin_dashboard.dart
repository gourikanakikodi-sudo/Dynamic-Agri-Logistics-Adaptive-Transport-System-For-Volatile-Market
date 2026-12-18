// ignore_for_file: use_build_context_synchronously
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/booking.dart';
import '../models/crop.dart';
import '../models/trip.dart';
import '../models/user.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';
import '../widgets/widgets.dart';

// ─── Admin accent (purple) kept separate from green brand ───────────────────
const Color _kPurple = Color(0xFF5B21B6);
const Color _kPurpleLight = Color(0xFFEDE9FE);
const Color _kPurpleMid = Color(0xFF7C3AED);

/// Section IDs used by the side-nav.
enum _AdminSection {
  overview,
  users,
  crops,
  bookings,
  trips,
  deliveries,
  configs,
}

extension _AdminSectionLabel on _AdminSection {
  String get label {
    switch (this) {
      case _AdminSection.overview:
        return 'Overview';
      case _AdminSection.users:
        return 'Users';
      case _AdminSection.crops:
        return 'Crop Listings';
      case _AdminSection.bookings:
        return 'Bookings';
      case _AdminSection.trips:
        return 'Trips';
      case _AdminSection.deliveries:
        return 'Deliveries';
      case _AdminSection.configs:
        return 'System Config';
    }
  }

  IconData get icon {
    switch (this) {
      case _AdminSection.overview:
        return Icons.dashboard_rounded;
      case _AdminSection.users:
        return Icons.people_alt_rounded;
      case _AdminSection.crops:
        return Icons.eco_rounded;
      case _AdminSection.bookings:
        return Icons.receipt_long_rounded;
      case _AdminSection.trips:
        return Icons.route_rounded;
      case _AdminSection.deliveries:
        return Icons.task_alt_rounded;
      case _AdminSection.configs:
        return Icons.tune_rounded;
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
class AdminDashboard extends StatefulWidget {
  const AdminDashboard({super.key});
  @override
  State<AdminDashboard> createState() => _AdminDashboardState();
}

class _AdminDashboardState extends State<AdminDashboard> {
  // ── navigation ────────────────────────────────────────────────────────────
  _AdminSection _section = _AdminSection.overview;
  final GlobalKey<ScaffoldState> _scaffoldKey = GlobalKey<ScaffoldState>();

  // ── data ──────────────────────────────────────────────────────────────────
  List<User> _users = [];
  List<CropListing> _crops = [];
  List<TransportBooking> _bookings = [];
  List<TripAssignment> _trips = [];
  List<DeliveryConfirmation> _confirmations = [];
  List<Map<String, dynamic>> _configs = [];
  Map<String, dynamic>? _healthInfo;

  bool _loading = true;
  String? _errorMessage;

  // ── search / filter state (per-section) ──────────────────────────────────
  String _userSearch = '';
  String _userRoleFilter = 'ALL';
  String _cropSearch = '';
  String _cropStatusFilter = 'ALL';
  String _bookingSearch = '';
  String _bookingStatusFilter = 'ALL';
  String _tripSearch = '';
  String _tripStatusFilter = 'ALL';
  String _deliverySearch = '';

  // ═══════════════════════════════════════════════════════════════════════════
  // LIFECYCLE
  // ═══════════════════════════════════════════════════════════════════════════

  @override
  void initState() {
    super.initState();
    _loadAll();
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // DATA
  // ═══════════════════════════════════════════════════════════════════════════

  Future<void> _loadAll() async {
    final token = Provider.of<AuthService>(context, listen: false).token;
    if (token == null) {
      if (mounted) setState(() => _loading = false);
      return;
    }
    setState(() {
      _loading = true;
      _errorMessage = null;
    });
    try {
      final results = await Future.wait([
        ApiService.getUsers(token),
        ApiService.getCrops(token),
        ApiService.getBookings(token),
        ApiService.getTrips(token),
        ApiService.getDeliveryHistory(token),
        ApiService.getSystemConfigs(token),
        ApiService.getHealth(),
      ]);
      if (mounted) {
        setState(() {
          _users = results[0] as List<User>;
          _crops = results[1] as List<CropListing>;
          _bookings = results[2] as List<TransportBooking>;
          _trips = results[3] as List<TripAssignment>;
          _confirmations = results[4] as List<DeliveryConfirmation>;
          _configs = results[5] as List<Map<String, dynamic>>;
          _healthInfo = results[6] as Map<String, dynamic>;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _loading = false;
          _errorMessage = e.toString().replaceAll('Exception: ', '');
        });
      }
    }
  }

  Future<void> _pingHealth() async {
    try {
      final h = await ApiService.getHealth();
      if (mounted) {
        setState(() => _healthInfo = h);
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(
              'API ${h['status']} • v${h['version'] ?? '1.0'} • DB: agrilogistics'),
          backgroundColor:
              h['status'] == 'UP' ? AppColors.successGreen : AppColors.errorRed,
          behavior: SnackBarBehavior.floating,
        ));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text('Health check failed: $e'),
          backgroundColor: AppColors.errorRed,
          behavior: SnackBarBehavior.floating,
        ));
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // DERIVED METRICS  (real data only)
  // ═══════════════════════════════════════════════════════════════════════════

  int get _totalUsers => _users.length;
  int get _totalFarmers =>
      _users.where((u) => u.role == UserRole.farmer).length;
  int get _totalDrivers =>
      _users.where((u) => u.role == UserRole.driver).length;
  int get _totalAgents =>
      _users.where((u) => u.role == UserRole.agent).length;
  int get _totalReceivers =>
      _users.where((u) => u.role == UserRole.receiver).length;
  int get _totalAdmins =>
      _users.where((u) => u.role == UserRole.admin).length;

  int get _availableCrops =>
      _crops.where((c) => c.status.toUpperCase() == 'AVAILABLE').length;
  int get _soldCrops =>
      _crops.where((c) => c.status.toUpperCase() == 'SOLD').length;
  int get _reservedCrops =>
      _crops.where((c) => c.status.toUpperCase() == 'RESERVED').length;

  int get _pendingBookings => _bookings
      .where((b) =>
          b.status.toUpperCase() == 'PENDING' ||
          b.status.toUpperCase() == 'REQUESTED')
      .length;
  int get _activeBookings => _bookings
      .where((b) =>
          b.status.toUpperCase() == 'IN_TRANSIT' ||
          b.status.toUpperCase() == 'ASSIGNED' ||
          b.status.toUpperCase() == 'ACCEPTED')
      .length;
  int get _completedBookings => _bookings
      .where((b) => b.status.toUpperCase() == 'DELIVERED')
      .length;

  int get _activeTrips => _trips
      .where((t) =>
          t.status != 'DELIVERED' &&
          t.status != 'COMPLETED' &&
          t.status != 'CANCELLED')
      .length;

  bool get _apiHealthy => _healthInfo?['status'] == 'UP';

  // ═══════════════════════════════════════════════════════════════════════════
  // BUILD
  // ═══════════════════════════════════════════════════════════════════════════

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthService>(context);
    final user = auth.currentUser;
    final width = MediaQuery.of(context).size.width;
    final isDesktop = width >= 1024;
    final isTablet = width >= 640 && width < 1024;

    return Scaffold(
      key: _scaffoldKey,
      backgroundColor: AppColors.backgroundLight,
      drawer: isDesktop ? null : _buildDrawer(user, auth),
      appBar: _buildAppBar(user, auth, isDesktop, isTablet),
      body: _loading
          ? const Center(child: CircularProgressIndicator(color: _kPurple))
          : _errorMessage != null
              ? _buildFullError()
              : isDesktop
                  ? _buildDesktopLayout(user)
                  : _buildMobileLayout(),
    );
  }

  // ── App bar ───────────────────────────────────────────────────────────────

  PreferredSizeWidget _buildAppBar(
      User? user, AuthService auth, bool isDesktop, bool isTablet) {
    return AppBar(
      backgroundColor: AppColors.surfaceWhite,
      foregroundColor: AppColors.textDark,
      elevation: 0,
      scrolledUnderElevation: 1,
      leading: isDesktop
          ? Padding(
              padding: const EdgeInsets.all(12),
              child: Container(
                decoration: BoxDecoration(
                  color: _kPurple,
                  borderRadius: BorderRadius.circular(AppDimensions.radiusSm),
                ),
                child: const Icon(Icons.admin_panel_settings_rounded,
                    color: Colors.white, size: 20),
              ),
            )
          : IconButton(
              icon: const Icon(Icons.menu_rounded),
              onPressed: () => _scaffoldKey.currentState?.openDrawer(),
            ),
      titleSpacing: 8,
      title: Row(
        children: [
          if (isDesktop) ...[
            const Text(
              'AgriMove',
              style: TextStyle(
                fontWeight: FontWeight.bold,
                fontSize: 17,
                color: _kPurple,
                letterSpacing: -0.3,
              ),
            ),
            const SizedBox(width: 6),
            const Text(
              'Admin',
              style: TextStyle(
                fontSize: 13,
                color: AppColors.textMuted,
                fontWeight: FontWeight.w500,
              ),
            ),
            const SizedBox(width: 24),
          ],
          Text(
            _section.label,
            style: const TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.bold,
              color: AppColors.textDark,
            ),
          ),
        ],
      ),
      actions: [
        // API health pill
        GestureDetector(
          onTap: _pingHealth,
          child: Container(
            margin: const EdgeInsets.symmetric(vertical: 12, horizontal: 4),
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: _apiHealthy
                  ? AppColors.successLight
                  : AppColors.errorLight,
              borderRadius: BorderRadius.circular(AppDimensions.radiusPill),
              border: Border.all(
                color: _apiHealthy
                    ? AppColors.successGreen.withValues(alpha: 0.4)
                    : AppColors.errorRed.withValues(alpha: 0.4),
              ),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.circle,
                    size: 7,
                    color: _apiHealthy
                        ? AppColors.successGreen
                        : AppColors.errorRed),
                const SizedBox(width: 5),
                Text(
                  _apiHealthy ? 'API UP' : 'API DOWN',
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.bold,
                    color: _apiHealthy
                        ? AppColors.successGreen
                        : AppColors.errorRed,
                  ),
                ),
              ],
            ),
          ),
        ),
        IconButton(
          icon: const Icon(Icons.refresh_rounded),
          tooltip: 'Refresh all data',
          onPressed: _loadAll,
        ),
        IconButton(
          icon: const Icon(Icons.logout_rounded),
          tooltip: 'Sign out',
          onPressed: () => auth.logout(),
        ),
        const SizedBox(width: 4),
      ],
      bottom: const PreferredSize(
        preferredSize: Size.fromHeight(1),
        child: Divider(height: 1, color: AppColors.borderLight),
      ),
    );
  }

  // ── Drawer (mobile/tablet) ────────────────────────────────────────────────

  Widget _buildDrawer(User? user, AuthService auth) {
    return Drawer(
      backgroundColor: AppColors.surfaceWhite,
      child: SafeArea(
        child: Column(
          children: [
            // Drawer header
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(AppDimensions.spacingLg),
              decoration: const BoxDecoration(
                gradient: LinearGradient(
                  colors: [_kPurpleMid, _kPurple],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const CircleAvatar(
                    radius: 24,
                    backgroundColor: Colors.white24,
                    child: Icon(Icons.admin_panel_settings_rounded,
                        color: Colors.white, size: 24),
                  ),
                  const SizedBox(height: 10),
                  Text(
                    user?.fullName ?? 'Administrator',
                    style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.bold,
                        fontSize: 15),
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: 2),
                  const Text(
                    'AgriMove Admin',
                    style:
                        TextStyle(color: Colors.white70, fontSize: 12),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 8),
            Expanded(
              child: ListView(
                padding:
                    const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                children: _AdminSection.values
                    .map((s) => _navTile(s, onTap: () {
                          setState(() => _section = s);
                          Navigator.pop(context);
                        }))
                    .toList(),
              ),
            ),
            const Divider(height: 1, color: AppColors.borderLight),
            ListTile(
              leading: const Icon(Icons.logout_rounded,
                  color: AppColors.errorRed, size: 20),
              title: const Text('Sign Out',
                  style: TextStyle(
                      color: AppColors.errorRed, fontWeight: FontWeight.w600)),
              onTap: () => auth.logout(),
            ),
          ],
        ),
      ),
    );
  }

  Widget _navTile(_AdminSection s, {VoidCallback? onTap}) {
    final selected = _section == s;
    return Container(
      margin: const EdgeInsets.only(bottom: 2),
      decoration: BoxDecoration(
        color: selected ? _kPurpleLight : Colors.transparent,
        borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
      ),
      child: ListTile(
        dense: true,
        leading: Icon(s.icon,
            size: 20,
            color: selected ? _kPurple : AppColors.textMuted),
        title: Text(
          s.label,
          style: TextStyle(
            fontSize: 14,
            fontWeight:
                selected ? FontWeight.bold : FontWeight.w500,
            color: selected ? _kPurple : AppColors.textBody,
          ),
        ),
        shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppDimensions.radiusMd)),
        onTap: onTap ?? () => setState(() => _section = s),
      ),
    );
  }

  // ── Desktop layout ────────────────────────────────────────────────────────

  Widget _buildDesktopLayout(User? user) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Left sidebar
        Container(
          width: 220,
          height: double.infinity,
          decoration: const BoxDecoration(
            color: AppColors.surfaceWhite,
            border: Border(
                right: BorderSide(color: AppColors.borderLight, width: 1)),
          ),
          child: Column(
            children: [
              // Mini profile
              Padding(
                padding: const EdgeInsets.all(AppDimensions.spacingMd),
                child: Row(
                  children: [
                    const CircleAvatar(
                      radius: 18,
                      backgroundColor: _kPurpleLight,
                      child: Icon(Icons.person_rounded,
                          color: _kPurple, size: 18),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            user?.fullName ?? 'Admin',
                            style: const TextStyle(
                                fontWeight: FontWeight.bold,
                                fontSize: 13,
                                color: AppColors.textDark),
                            overflow: TextOverflow.ellipsis,
                          ),
                          const Text('Administrator',
                              style: TextStyle(
                                  fontSize: 11, color: AppColors.textMuted)),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const Divider(height: 1, color: AppColors.borderLight),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                      horizontal: 8, vertical: 8),
                  child: ListView(
                    children: _AdminSection.values
                        .map((s) => _navTile(s))
                        .toList(),
                  ),
                ),
              ),
            ],
          ),
        ),
        // Main content
        Expanded(
          child: _buildSectionContent(),
        ),
      ],
    );
  }

  // ── Mobile layout ─────────────────────────────────────────────────────────

  Widget _buildMobileLayout() => _buildSectionContent();

  // ── Section dispatcher ────────────────────────────────────────────────────

  Widget _buildSectionContent() {
    switch (_section) {
      case _AdminSection.overview:
        return _buildOverviewSection();
      case _AdminSection.users:
        return _buildUsersSection();
      case _AdminSection.crops:
        return _buildCropsSection();
      case _AdminSection.bookings:
        return _buildBookingsSection();
      case _AdminSection.trips:
        return _buildTripsSection();
      case _AdminSection.deliveries:
        return _buildDeliveriesSection();
      case _AdminSection.configs:
        return _buildConfigsSection();
    }
  }

  // ── Full-page error ───────────────────────────────────────────────────────

  Widget _buildFullError() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(AppDimensions.spacingLg),
        child: MaxContentWidth(
          maxWidth: 480,
          child: AppErrorState(
            title: 'Failed to load admin data',
            message: _errorMessage!,
            onRetry: _loadAll,
          ),
        ),
      ),
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SECTION: OVERVIEW
  // ═══════════════════════════════════════════════════════════════════════════

  Widget _buildOverviewSection() {
    return RefreshIndicator(
      onRefresh: _loadAll,
      color: _kPurple,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(AppDimensions.spacingLg),
        child: MaxContentWidth(
          maxWidth: 1200,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _sectionTitle('Platform Overview',
                  'Live metrics from the agrilogistics database'),
              const SizedBox(height: AppDimensions.spacingMd),

              // ── Row 1: User KPIs ─────────────────────────────────────
              _subHeading('Registered Users'),
              const SizedBox(height: AppDimensions.spacingSm),
              ResponsiveGrid(
                mobileColumns: 2,
                tabletColumns: 3,
                desktopColumns: 6,
                spacing: AppDimensions.spacingMd,
                runSpacing: AppDimensions.spacingMd,
                children: [
                  _kpi('Total', '$_totalUsers',
                      Icons.people_rounded, _kPurple),
                  _kpi('Farmers', '$_totalFarmers',
                      Icons.agriculture_rounded, AppColors.primaryGreen),
                  _kpi('Agents', '$_totalAgents',
                      Icons.business_center_rounded, AppColors.infoBlue),
                  _kpi('Drivers', '$_totalDrivers',
                      Icons.local_shipping_rounded, AppColors.warningAmber),
                  _kpi('Receivers', '$_totalReceivers',
                      Icons.warehouse_rounded, const Color(0xFF0D9488)),
                  _kpi('Admins', '$_totalAdmins',
                      Icons.admin_panel_settings_rounded, _kPurpleMid),
                ],
              ),
              const SizedBox(height: AppDimensions.spacingLg),

              // ── Row 2: Crop KPIs ─────────────────────────────────────
              _subHeading('Crop Listings  (${_crops.length} total)'),
              const SizedBox(height: AppDimensions.spacingSm),
              ResponsiveGrid(
                mobileColumns: 2,
                tabletColumns: 2,
                desktopColumns: 4,
                spacing: AppDimensions.spacingMd,
                runSpacing: AppDimensions.spacingMd,
                children: [
                  _kpi('Total Listings', '${_crops.length}',
                      Icons.eco_rounded, AppColors.primaryGreen),
                  _kpi('Available', '$_availableCrops',
                      Icons.check_circle_outline_rounded,
                      AppColors.successGreen),
                  _kpi('Reserved', '$_reservedCrops',
                      Icons.bookmark_border_rounded, AppColors.warningAmber),
                  _kpi('Sold', '$_soldCrops',
                      Icons.sell_outlined, AppColors.textMuted),
                ],
              ),
              const SizedBox(height: AppDimensions.spacingLg),

              // ── Row 3: Bookings & Trips ──────────────────────────────
              _subHeading('Bookings & Logistics'),
              const SizedBox(height: AppDimensions.spacingSm),
              ResponsiveGrid(
                mobileColumns: 2,
                tabletColumns: 3,
                desktopColumns: 6,
                spacing: AppDimensions.spacingMd,
                runSpacing: AppDimensions.spacingMd,
                children: [
                  _kpi('Total Bookings', '${_bookings.length}',
                      Icons.receipt_long_rounded, AppColors.infoBlue),
                  _kpi('Pending', '$_pendingBookings',
                      Icons.hourglass_top_outlined, AppColors.warningAmber),
                  _kpi('Active', '$_activeBookings',
                      Icons.local_shipping_outlined, AppColors.primaryGreen),
                  _kpi('Completed', '$_completedBookings',
                      Icons.done_all_rounded, AppColors.successGreen),
                  _kpi('Active Trips', '$_activeTrips',
                      Icons.route_rounded, AppColors.infoBlue),
                  _kpi('Deliveries', '${_confirmations.length}',
                      Icons.task_alt_rounded, AppColors.successGreen),
                ],
              ),
              const SizedBox(height: AppDimensions.spacingLg),

              // ── User role distribution bar ───────────────────────────
              if (_totalUsers > 0) ...[
                _subHeading('User Role Distribution'),
                const SizedBox(height: AppDimensions.spacingSm),
                _buildRoleDistributionBar(),
                const SizedBox(height: AppDimensions.spacingLg),
              ],

              // ── Shipment status distribution bar ─────────────────────
              if (_trips.isNotEmpty) ...[
                _subHeading('Shipment Status Distribution'),
                const SizedBox(height: AppDimensions.spacingSm),
                _buildShipmentStatusBar(),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _kpi(String title, String value, IconData icon, Color color) {
    return Container(
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      padding: const EdgeInsets.all(AppDimensions.spacingMd),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: color.withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(AppDimensions.radiusSm),
            ),
            child: Icon(icon, color: color, size: 18),
          ),
          const SizedBox(height: 10),
          Text(
            value,
            style: TextStyle(
              fontWeight: FontWeight.bold,
              fontSize: 26,
              color: color,
              letterSpacing: -0.5,
              height: 1,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            title,
            style: const TextStyle(
              fontSize: 12,
              color: AppColors.textMuted,
              height: 1.3,
            ),
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
          ),
        ],
      ),
    );
  }

  Widget _buildRoleDistributionBar() {
    final roles = [
      ('Farmers', _totalFarmers, AppColors.primaryGreen),
      ('Agents', _totalAgents, AppColors.infoBlue),
      ('Drivers', _totalDrivers, AppColors.warningAmber),
      ('Receivers', _totalReceivers, const Color(0xFF0D9488)),
      ('Admins', _totalAdmins, _kPurpleMid),
    ];

    return _DistributionBar(
      title: 'Users by Role',
      items: roles
          .map((r) => _DistItem(r.$1, r.$2, _totalUsers, r.$3))
          .toList(),
    );
  }

  Widget _buildShipmentStatusBar() {
    final statusGroups = <String, int>{};
    for (final t in _trips) {
      final s = t.status.toUpperCase();
      statusGroups[s] = (statusGroups[s] ?? 0) + 1;
    }
    final total = _trips.length;
    final colors = {
      'ASSIGNED': AppColors.infoBlue,
      'EN_ROUTE_PICKUP': AppColors.warningAmber,
      'AT_PICKUP': AppColors.warningAmber,
      'PICKED_UP': AppColors.warningAmber,
      'IN_TRANSIT': AppColors.primaryGreen,
      'ARRIVED': const Color(0xFF0D9488),
      'AT_DELIVERY': const Color(0xFF0D9488),
      'DELIVERED': AppColors.successGreen,
      'COMPLETED': AppColors.successGreen,
      'CANCELLED': AppColors.errorRed,
    };

    return _DistributionBar(
      title: 'Trip Statuses',
      items: statusGroups.entries
          .map((e) => _DistItem(
              e.key.replaceAll('_', ' '),
              e.value,
              total,
              colors[e.key] ?? AppColors.textMuted))
          .toList(),
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SECTION: USERS
  // ═══════════════════════════════════════════════════════════════════════════

  Widget _buildUsersSection() {
    final filtered = _users.where((u) {
      final matchRole = _userRoleFilter == 'ALL' ||
          u.role.toShortString().toUpperCase() == _userRoleFilter;
      final q = _userSearch.toLowerCase();
      final matchSearch = q.isEmpty ||
          u.fullName.toLowerCase().contains(q) ||
          u.phone.toLowerCase().contains(q) ||
          (u.email?.toLowerCase().contains(q) ?? false);
      return matchRole && matchSearch;
    }).toList();

    return _sectionScroll(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _sectionTitle('User Management',
              '${filtered.length} of ${_users.length} registered accounts'),
          const SizedBox(height: AppDimensions.spacingMd),

          // Search + filter bar
          _searchFilterBar(
            searchHint: 'Search by name, phone or email…',
            searchValue: _userSearch,
            onSearch: (v) => setState(() => _userSearch = v),
            filterValue: _userRoleFilter,
            filterItems: const [
              DropdownMenuItem(value: 'ALL', child: Text('All Roles')),
              DropdownMenuItem(value: 'FARMER', child: Text('Farmers')),
              DropdownMenuItem(value: 'AGENT', child: Text('Agents')),
              DropdownMenuItem(value: 'DRIVER', child: Text('Drivers')),
              DropdownMenuItem(value: 'RECEIVER', child: Text('Receivers')),
              DropdownMenuItem(value: 'ADMIN', child: Text('Admins')),
            ],
            onFilter: (v) {
              if (v != null) setState(() => _userRoleFilter = v);
            },
          ),
          const SizedBox(height: AppDimensions.spacingMd),

          if (filtered.isEmpty)
            const AppEmptyState(
              title: 'No users found',
              message:
                  'No accounts match your search or filter criteria.',
              icon: Icons.people_outline_rounded,
            )
          else
            ListView.separated(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: filtered.length,
              separatorBuilder: (_, __) =>
                  const SizedBox(height: AppDimensions.spacingSm),
              itemBuilder: (_, i) => _buildUserCard(filtered[i]),
            ),
        ],
      ),
    );
  }

  Widget _buildUserCard(User u) {
    final color = _roleColor(u.role);
    final initials =
        u.fullName.isNotEmpty ? u.fullName[0].toUpperCase() : '?';
    final shortId = u.id.length > 8
        ? u.id.substring(0, 8).toUpperCase()
        : u.id.toUpperCase();

    return Container(
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      padding: const EdgeInsets.all(AppDimensions.spacingMd),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          CircleAvatar(
            radius: 22,
            backgroundColor: color.withValues(alpha: 0.15),
            child: Text(initials,
                style: TextStyle(
                    fontWeight: FontWeight.bold,
                    color: color,
                    fontSize: 16)),
          ),
          const SizedBox(width: AppDimensions.spacingMd),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(u.fullName,
                          style: const TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 15,
                              color: AppColors.textDark),
                          overflow: TextOverflow.ellipsis),
                    ),
                    const SizedBox(width: 8),
                    _roleBadge(u.role),
                  ],
                ),
                const SizedBox(height: 4),
                _iconText(Icons.phone_rounded, AppColors.textMuted, u.phone),
                if (u.email != null && u.email!.isNotEmpty) ...[
                  const SizedBox(height: 2),
                  _iconText(Icons.email_outlined, AppColors.textMuted, u.email!),
                ],
                const SizedBox(height: 3),
                Text('ID: $shortId…',
                    style: const TextStyle(
                        fontSize: 10,
                        color: AppColors.textSubtle,
                        fontFamily: 'monospace')),
              ],
            ),
          ),
          // Active / inactive dot
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Tooltip(
              message: u.isActive ? 'Active' : 'Inactive',
              child: Icon(Icons.circle,
                  size: 9,
                  color: u.isActive
                      ? AppColors.successGreen
                      : AppColors.errorRed),
            ),
          ),
        ],
      ),
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SECTION: CROPS
  // ═══════════════════════════════════════════════════════════════════════════

  Widget _buildCropsSection() {
    final filtered = _crops.where((c) {
      final matchStatus = _cropStatusFilter == 'ALL' ||
          c.status.toUpperCase() == _cropStatusFilter;
      final q = _cropSearch.toLowerCase();
      final matchSearch = q.isEmpty ||
          c.cropType.toLowerCase().contains(q) ||
          c.location.toLowerCase().contains(q) ||
          (c.farmerName?.toLowerCase().contains(q) ?? false);
      return matchStatus && matchSearch;
    }).toList();

    return _sectionScroll(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _sectionTitle('Crop Listings',
              '${filtered.length} of ${_crops.length} produce records'),
          const SizedBox(height: AppDimensions.spacingMd),
          _searchFilterBar(
            searchHint: 'Search by crop type, location or farmer…',
            searchValue: _cropSearch,
            onSearch: (v) => setState(() => _cropSearch = v),
            filterValue: _cropStatusFilter,
            filterItems: const [
              DropdownMenuItem(value: 'ALL', child: Text('All Statuses')),
              DropdownMenuItem(value: 'AVAILABLE', child: Text('Available')),
              DropdownMenuItem(value: 'RESERVED', child: Text('Reserved')),
              DropdownMenuItem(value: 'SOLD', child: Text('Sold')),
              DropdownMenuItem(value: 'CANCELLED', child: Text('Cancelled')),
              DropdownMenuItem(value: 'EXPIRED', child: Text('Expired')),
            ],
            onFilter: (v) {
              if (v != null) setState(() => _cropStatusFilter = v);
            },
          ),
          const SizedBox(height: AppDimensions.spacingMd),
          if (filtered.isEmpty)
            const AppEmptyState(
              title: 'No crop listings found',
              message: 'No listings match your search or filter.',
              icon: Icons.eco_outlined,
            )
          else
            ListView.separated(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: filtered.length,
              separatorBuilder: (_, __) =>
                  const SizedBox(height: AppDimensions.spacingSm),
              itemBuilder: (_, i) => _buildCropCard(filtered[i]),
            ),
        ],
      ),
    );
  }

  Widget _buildCropCard(CropListing c) {
    final statusColor = _statusColor(c.status);

    return Container(
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      padding: const EdgeInsets.all(AppDimensions.spacingMd),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: AppColors.accentSage,
                  borderRadius: BorderRadius.circular(AppDimensions.radiusSm),
                ),
                child: const Icon(Icons.eco_rounded,
                    color: AppColors.primaryGreen, size: 18),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(c.cropType,
                              style: const TextStyle(
                                  fontWeight: FontWeight.bold,
                                  fontSize: 15,
                                  color: AppColors.textDark)),
                        ),
                        const SizedBox(width: 8),
                        _statusBadge(c.status, statusColor),
                      ],
                    ),
                    const SizedBox(height: 3),
                    _iconText(Icons.person_outline_rounded,
                        AppColors.textMuted, c.farmerName ?? 'Farmer'),
                    _iconText(Icons.location_on_outlined,
                        AppColors.textMuted, c.location),
                  ],
                ),
              ),
            ],
          ),
          const Divider(height: 18, color: AppColors.borderLight),
          Wrap(
            spacing: 24,
            runSpacing: 6,
            children: [
              _labelValue('Volume',
                  '${c.quantityKg.toStringAsFixed(0)} ${c.unit}',
                  color: AppColors.textDark),
              _labelValue('Price',
                  '₹${c.askingPricePerKg.toStringAsFixed(0)}/${c.unit}',
                  color: AppColors.primaryGreen),
              _labelValue('Est. Value',
                  '₹${(c.quantityKg * c.askingPricePerKg).toStringAsFixed(0)}',
                  color: AppColors.textDark),
            ],
          ),
        ],
      ),
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SECTION: BOOKINGS
  // ═══════════════════════════════════════════════════════════════════════════

  Widget _buildBookingsSection() {
    final filtered = _bookings.where((b) {
      final matchStatus = _bookingStatusFilter == 'ALL' ||
          b.status.toUpperCase() == _bookingStatusFilter;
      final q = _bookingSearch.toLowerCase();
      final matchSearch = q.isEmpty ||
          b.origin.toLowerCase().contains(q) ||
          b.destination.toLowerCase().contains(q) ||
          (b.requesterName?.toLowerCase().contains(q) ?? false) ||
          (b.cropName?.toLowerCase().contains(q) ?? false) ||
          b.id.toLowerCase().contains(q);
      return matchStatus && matchSearch;
    }).toList();

    return _sectionScroll(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _sectionTitle('Transport Bookings',
              '${filtered.length} of ${_bookings.length} booking records'),
          const SizedBox(height: AppDimensions.spacingMd),
          _searchFilterBar(
            searchHint: 'Search by route, farmer, crop or ID…',
            searchValue: _bookingSearch,
            onSearch: (v) => setState(() => _bookingSearch = v),
            filterValue: _bookingStatusFilter,
            filterItems: const [
              DropdownMenuItem(value: 'ALL', child: Text('All Statuses')),
              DropdownMenuItem(value: 'PENDING', child: Text('Pending')),
              DropdownMenuItem(value: 'REQUESTED', child: Text('Requested')),
              DropdownMenuItem(value: 'ACCEPTED', child: Text('Accepted')),
              DropdownMenuItem(value: 'ASSIGNED', child: Text('Assigned')),
              DropdownMenuItem(value: 'IN_TRANSIT', child: Text('In Transit')),
              DropdownMenuItem(value: 'DELIVERED', child: Text('Delivered')),
              DropdownMenuItem(value: 'CANCELLED', child: Text('Cancelled')),
            ],
            onFilter: (v) {
              if (v != null) setState(() => _bookingStatusFilter = v);
            },
          ),
          const SizedBox(height: AppDimensions.spacingMd),
          if (filtered.isEmpty)
            const AppEmptyState(
              title: 'No bookings found',
              message: 'No transport bookings match your filter.',
              icon: Icons.receipt_long_outlined,
            )
          else
            ListView.separated(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: filtered.length,
              separatorBuilder: (_, __) =>
                  const SizedBox(height: AppDimensions.spacingSm),
              itemBuilder: (_, i) => _buildBookingCard(filtered[i]),
            ),
        ],
      ),
    );
  }

  Widget _buildBookingCard(TransportBooking b) {
    final statusColor = _statusColor(b.status);
    final shortId = b.id.length > 8
        ? b.id.substring(0, 8).toUpperCase()
        : b.id.toUpperCase();

    return Container(
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      padding: const EdgeInsets.all(AppDimensions.spacingMd),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Header: ID + status
          Row(
            children: [
              Expanded(
                child: Text('BK #$shortId',
                    style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      fontSize: 13,
                      color: AppColors.primaryGreen,
                      fontFamily: 'monospace',
                    )),
              ),
              _statusBadge(b.status, statusColor),
            ],
          ),
          const SizedBox(height: 8),
          // Route
          _routeColumn(b.origin, b.destination),
          const Divider(height: 16, color: AppColors.borderLight),
          // Meta
          Wrap(
            spacing: 16,
            runSpacing: 4,
            children: [
              if (b.requesterName != null)
                _iconText(Icons.person_outline_rounded, AppColors.textMuted,
                    'Requester: ${b.requesterName}'),
              if (b.cropName != null)
                _iconText(Icons.eco_outlined, AppColors.primaryGreen,
                    b.cropName!),
              _iconText(Icons.scale_rounded, AppColors.textMuted,
                  '${b.totalWeightKg.toStringAsFixed(0)} kg'),
              _iconText(Icons.local_shipping_outlined, AppColors.textMuted,
                  b.vehicleTypeRequired),
            ],
          ),
          if (b.driverName != null && b.driverName!.isNotEmpty) ...[
            const SizedBox(height: 4),
            _iconText(Icons.drive_eta_rounded, AppColors.infoBlue,
                'Driver: ${b.driverName}'
                '${b.vehiclePlate != null ? '  •  ${b.vehiclePlate}' : ''}'),
          ],
          const SizedBox(height: 8),
          Text('Est. Tariff: ₹${b.estimatedCost.toStringAsFixed(0)}',
              style: const TextStyle(
                  fontWeight: FontWeight.bold,
                  color: AppColors.primaryGreen,
                  fontSize: 14)),
        ],
      ),
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SECTION: TRIPS
  // ═══════════════════════════════════════════════════════════════════════════

  Widget _buildTripsSection() {
    final filtered = _trips.where((t) {
      final matchStatus = _tripStatusFilter == 'ALL' ||
          t.status.toUpperCase() == _tripStatusFilter;
      final q = _tripSearch.toLowerCase();
      final matchSearch = q.isEmpty ||
          (t.driverName?.toLowerCase().contains(q) ?? false) ||
          (t.vehiclePlate?.toLowerCase().contains(q) ?? false) ||
          (t.origin?.toLowerCase().contains(q) ?? false) ||
          (t.destination?.toLowerCase().contains(q) ?? false) ||
          (t.cropName?.toLowerCase().contains(q) ?? false) ||
          t.id.toLowerCase().contains(q);
      return matchStatus && matchSearch;
    }).toList();

    return _sectionScroll(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _sectionTitle('Trip Management',
              '${filtered.length} of ${_trips.length} trip records'),
          const SizedBox(height: AppDimensions.spacingMd),
          _searchFilterBar(
            searchHint: 'Search by driver, vehicle, route or crop…',
            searchValue: _tripSearch,
            onSearch: (v) => setState(() => _tripSearch = v),
            filterValue: _tripStatusFilter,
            filterItems: const [
              DropdownMenuItem(value: 'ALL', child: Text('All Statuses')),
              DropdownMenuItem(value: 'ASSIGNED', child: Text('Assigned')),
              DropdownMenuItem(
                  value: 'EN_ROUTE_PICKUP', child: Text('En Route Pickup')),
              DropdownMenuItem(value: 'PICKED_UP', child: Text('Picked Up')),
              DropdownMenuItem(value: 'IN_TRANSIT', child: Text('In Transit')),
              DropdownMenuItem(value: 'ARRIVED', child: Text('Arrived')),
              DropdownMenuItem(value: 'DELIVERED', child: Text('Delivered')),
              DropdownMenuItem(value: 'COMPLETED', child: Text('Completed')),
              DropdownMenuItem(value: 'CANCELLED', child: Text('Cancelled')),
            ],
            onFilter: (v) {
              if (v != null) setState(() => _tripStatusFilter = v);
            },
          ),
          const SizedBox(height: AppDimensions.spacingMd),
          if (filtered.isEmpty)
            const AppEmptyState(
              title: 'No trips found',
              message: 'No trip records match your search or filter.',
              icon: Icons.route_rounded,
            )
          else
            ListView.separated(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: filtered.length,
              separatorBuilder: (_, __) =>
                  const SizedBox(height: AppDimensions.spacingSm),
              itemBuilder: (_, i) => _buildTripCard(filtered[i]),
            ),
        ],
      ),
    );
  }

  Widget _buildTripCard(TripAssignment t) {
    final statusColor = _statusColor(t.status);
    final shortId = t.id.length > 8
        ? t.id.substring(0, 8).toUpperCase()
        : t.id.toUpperCase();

    return Container(
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      padding: const EdgeInsets.all(AppDimensions.spacingMd),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text('TRIP #$shortId',
                    style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      fontSize: 13,
                      color: AppColors.primaryGreen,
                      fontFamily: 'monospace',
                    )),
              ),
              _statusBadge(t.status, statusColor),
            ],
          ),
          const SizedBox(height: 8),

          // Driver + vehicle
          _iconText(Icons.person_outline_rounded, AppColors.textMuted,
              'Driver: ${t.driverName ?? 'N/A'}'
              '  •  ${t.vehiclePlate ?? 'N/A'}'),

          if (t.cropName != null) ...[
            const SizedBox(height: 2),
            _iconText(Icons.eco_outlined, AppColors.primaryGreen, t.cropName!),
          ],

          // Route
          if (t.origin != null || t.destination != null) ...[
            const SizedBox(height: 8),
            _routeColumn(t.origin ?? '—', t.destination ?? '—'),
          ],

          const SizedBox(height: 8),
          Row(
            children: [
              _labelValue('Tariff',
                  '₹${t.price.toStringAsFixed(0)}',
                  color: AppColors.primaryGreen),
              const SizedBox(width: 20),
              if (t.totalWeightKg != null)
                _labelValue('Cargo',
                    '${t.totalWeightKg!.toStringAsFixed(0)} kg',
                    color: AppColors.textDark),
            ],
          ),
        ],
      ),
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SECTION: DELIVERIES
  // ═══════════════════════════════════════════════════════════════════════════

  Widget _buildDeliveriesSection() {
    final filtered = _confirmations.where((c) {
      final q = _deliverySearch.toLowerCase();
      return q.isEmpty ||
          (c.cropName?.toLowerCase().contains(q) ?? false) ||
          (c.driverName?.toLowerCase().contains(q) ?? false) ||
          (c.receiverName?.toLowerCase().contains(q) ?? false) ||
          (c.vehiclePlate?.toLowerCase().contains(q) ?? false) ||
          c.tripId.toLowerCase().contains(q);
    }).toList();

    return _sectionScroll(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _sectionTitle('Delivery Records',
              '${filtered.length} of ${_confirmations.length} confirmed receipts'),
          const SizedBox(height: AppDimensions.spacingMd),

          // Search only (no status filter — all are DELIVERED)
          _searchBar(
            hint: 'Search by crop, driver, receiver or vehicle…',
            value: _deliverySearch,
            onChanged: (v) => setState(() => _deliverySearch = v),
          ),
          const SizedBox(height: AppDimensions.spacingMd),

          if (filtered.isEmpty)
            const AppEmptyState(
              title: 'No delivery records',
              message: 'No confirmed delivery receipts match your search.',
              icon: Icons.task_alt_rounded,
            )
          else
            ListView.separated(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: filtered.length,
              separatorBuilder: (_, __) =>
                  const SizedBox(height: AppDimensions.spacingSm),
              itemBuilder: (_, i) => _buildDeliveryCard(filtered[i]),
            ),
        ],
      ),
    );
  }

  Widget _buildDeliveryCard(DeliveryConfirmation c) {
    final condColor = _conditionColor(c.conditionRating);
    String confirmedStr = c.confirmedAt;
    if (confirmedStr.length >= 16) {
      confirmedStr = confirmedStr.substring(0, 16).replaceFirst('T', '  ');
    }
    final shortTripId = c.tripId.length > 8
        ? c.tripId.substring(0, 8).toUpperCase()
        : c.tripId.toUpperCase();

    return Container(
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(
          color: c.conditionRating == 'DAMAGED'
              ? AppColors.errorRed.withValues(alpha: 0.3)
              : AppColors.borderLight,
        ),
        boxShadow: AppShadows.cardShadow,
      ),
      padding: const EdgeInsets.all(AppDimensions.spacingMd),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Row(
                  children: [
                    const Icon(Icons.eco_rounded,
                        color: AppColors.successGreen, size: 16),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(c.cropName ?? 'Agricultural Produce',
                          style: const TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 15,
                              color: AppColors.textDark),
                          overflow: TextOverflow.ellipsis),
                    ),
                  ],
                ),
              ),
              _statusBadge(c.conditionRating, condColor),
            ],
          ),
          const Divider(height: 16, color: AppColors.borderLight),

          Wrap(
            spacing: 20,
            runSpacing: 4,
            children: [
              _labelValue('Received',
                  '${c.receivedQuantity.toStringAsFixed(0)} kg',
                  color: AppColors.successGreen),
              if (c.expectedQuantityKg != null)
                _labelValue('Expected',
                    '${c.expectedQuantityKg!.toStringAsFixed(0)} kg',
                    color: AppColors.textMuted),
            ],
          ),
          const SizedBox(height: 6),
          _iconText(Icons.person_outline_rounded, AppColors.textMuted,
              'Receiver: ${c.receiverName ?? 'N/A'}'),
          if (c.driverName != null)
            _iconText(Icons.drive_eta_rounded, AppColors.textMuted,
                'Driver: ${c.driverName}'
                '${c.vehiclePlate != null ? '  •  ${c.vehiclePlate}' : ''}'),
          if (c.origin != null)
            _iconText(Icons.route_rounded, AppColors.textMuted,
                '${c.origin} ➔ ${c.destination ?? '—'}'),
          const SizedBox(height: 6),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('TRIP #$shortTripId',
                  style: const TextStyle(
                      fontSize: 11,
                      color: AppColors.textSubtle,
                      fontFamily: 'monospace')),
              Row(
                children: [
                  const Icon(Icons.access_time_rounded,
                      size: 12, color: AppColors.textSubtle),
                  const SizedBox(width: 3),
                  Text(confirmedStr,
                      style: const TextStyle(
                          fontSize: 11, color: AppColors.textSubtle)),
                ],
              ),
            ],
          ),
          if (c.issueNotes != null && c.issueNotes!.isNotEmpty) ...[
            const SizedBox(height: 8),
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: AppColors.errorLight,
                borderRadius: BorderRadius.circular(AppDimensions.radiusSm),
                border: Border.all(
                    color: AppColors.errorRed.withValues(alpha: 0.25)),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(Icons.report_problem_outlined,
                      size: 14, color: AppColors.errorRed),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(c.issueNotes!,
                        style: const TextStyle(
                            fontSize: 12,
                            color: AppColors.errorRed,
                            fontStyle: FontStyle.italic)),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SECTION: CONFIGS
  // ═══════════════════════════════════════════════════════════════════════════

  Widget _buildConfigsSection() {
    return _sectionScroll(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: _sectionTitle('System Configuration',
                    'Dynamic pricing rates and operational parameters'),
              ),
              ElevatedButton.icon(
                onPressed: () => _showConfigEditDialog(),
                icon: const Icon(Icons.add_rounded, size: 16),
                label: const Text('Add Setting'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: _kPurple,
                  foregroundColor: Colors.white,
                  padding: const EdgeInsets.symmetric(
                      horizontal: 14, vertical: 10),
                  textStyle: const TextStyle(
                      fontSize: 13, fontWeight: FontWeight.w600),
                ),
              ),
            ],
          ),
          const SizedBox(height: AppDimensions.spacingMd),

          if (_configs.isEmpty)
            const AppEmptyState(
              title: 'No configurations',
              message:
                  'No system configuration keys have been created yet.',
              icon: Icons.tune_rounded,
            )
          else
            ListView.separated(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: _configs.length,
              separatorBuilder: (_, __) =>
                  const SizedBox(height: AppDimensions.spacingSm),
              itemBuilder: (_, i) => _buildConfigCard(_configs[i]),
            ),
        ],
      ),
    );
  }

  Widget _buildConfigCard(Map<String, dynamic> c) {
    final key = (c['key'] ?? '').toString();
    final val = (c['value'] ?? '').toString();
    final desc =
        (c['description'] ?? 'No description provided').toString();
    final updatedAt = (c['updatedAt'] ?? '').toString();

    return Container(
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      padding: const EdgeInsets.all(AppDimensions.spacingMd),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Text(key,
                    style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 14,
                        color: AppColors.textDark)),
              ),
              IconButton(
                icon: const Icon(Icons.edit_rounded,
                    color: _kPurple, size: 20),
                tooltip: 'Edit',
                onPressed: () => _showConfigEditDialog(config: c),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: _kPurpleLight,
              borderRadius: BorderRadius.circular(AppDimensions.radiusSm),
            ),
            child: Text('Value: $val',
                style: const TextStyle(
                    fontWeight: FontWeight.bold,
                    fontSize: 14,
                    color: _kPurple)),
          ),
          const SizedBox(height: 8),
          Text(desc,
              style: const TextStyle(
                  fontSize: 12, color: AppColors.textMuted, height: 1.4)),
          if (updatedAt.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text('Last updated: $updatedAt',
                style: const TextStyle(
                    fontSize: 10, color: AppColors.textSubtle)),
          ],
        ],
      ),
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // CONFIG DIALOG  (unchanged logic, improved layout)
  // ═══════════════════════════════════════════════════════════════════════════

  void _showConfigEditDialog({Map<String, dynamic>? config}) {
    final isNew = config == null;
    final formKey = GlobalKey<FormState>();
    final keyCtrl = TextEditingController(text: config?['key'] ?? '');
    final valCtrl = TextEditingController(text: config?['value'] ?? '');
    final descCtrl =
        TextEditingController(text: config?['description'] ?? '');

    showDialog(
      context: context,
      builder: (ctx) => Dialog(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 500),
          child: Padding(
            padding: const EdgeInsets.all(AppDimensions.spacingLg),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(Icons.tune_rounded, color: _kPurple, size: 20),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                          isNew
                              ? 'Add System Setting'
                              : 'Edit Config: ${config['key']}',
                          style: const TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 17,
                              color: AppColors.textDark),
                          overflow: TextOverflow.ellipsis),
                    ),
                    IconButton(
                      icon: const Icon(Icons.close_rounded, size: 20),
                      onPressed: () => Navigator.pop(ctx),
                    ),
                  ],
                ),
                const Divider(height: 20),
                Form(
                  key: formKey,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (isNew) ...[
                        TextFormField(
                          controller: keyCtrl,
                          decoration: const InputDecoration(
                            labelText: 'Setting Key *',
                            hintText: 'e.g. SURCHARGE_RATE',
                            prefixIcon: Icon(Icons.vpn_key_outlined,
                                color: _kPurple),
                          ),
                          validator: (v) => v == null || v.trim().isEmpty
                              ? 'Key is required'
                              : null,
                        ),
                        const SizedBox(height: 14),
                      ],
                      TextFormField(
                        controller: valCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Value *',
                          prefixIcon:
                              Icon(Icons.edit_outlined, color: _kPurple),
                        ),
                        validator: (v) {
                          if (v == null || v.trim().isEmpty) {
                            return 'Value is required';
                          }
                          final k = isNew
                              ? keyCtrl.text.trim().toUpperCase()
                              : config['key'].toString().toUpperCase();
                          if (k == 'BASE_TRANSPORT_TARIFF_PER_KM') {
                            final n = double.tryParse(v);
                            if (n == null || n <= 0) {
                              return 'Must be a positive number';
                            }
                          }
                          if (k == 'AGENT_COMMISSION_PERCENT') {
                            final n = double.tryParse(v);
                            if (n == null || n < 0 || n > 100) {
                              return 'Must be 0–100';
                            }
                          }
                          return null;
                        },
                      ),
                      const SizedBox(height: 14),
                      TextFormField(
                        controller: descCtrl,
                        decoration: const InputDecoration(
                          labelText: 'Description (optional)',
                          prefixIcon: Icon(Icons.notes_rounded,
                              color: AppColors.textMuted),
                        ),
                        maxLines: 2,
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 20),
                Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    TextButton(
                      onPressed: () => Navigator.pop(ctx),
                      child: const Text('Cancel'),
                    ),
                    const SizedBox(width: 10),
                    ElevatedButton(
                      style: ElevatedButton.styleFrom(
                          backgroundColor: _kPurple,
                          foregroundColor: Colors.white),
                      onPressed: () async {
                        if (formKey.currentState!.validate()) {
                          final auth = Provider.of<AuthService>(context,
                              listen: false);
                          if (auth.token == null) return;
                          final key = isNew
                              ? keyCtrl.text.trim().toUpperCase()
                              : config['key'];
                          final val = valCtrl.text.trim();
                          final desc = descCtrl.text.trim();
                          try {
                            await ApiService.updateSystemConfig(
                                auth.token!, key, val,
                                description: desc);
                            if (mounted) {
                              Navigator.pop(ctx);
                              ScaffoldMessenger.of(context)
                                  .showSnackBar(SnackBar(
                                content: Text(
                                    'Config "$key" saved successfully!'),
                                backgroundColor: AppColors.successGreen,
                                behavior: SnackBarBehavior.floating,
                              ));
                              _loadAll();
                            }
                          } catch (e) {
                            if (mounted) {
                              ScaffoldMessenger.of(context)
                                  .showSnackBar(SnackBar(
                                content: Text('Error: $e'),
                                backgroundColor: AppColors.errorRed,
                                behavior: SnackBarBehavior.floating,
                              ));
                            }
                          }
                        }
                      },
                      child: const Text('Save Setting'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SHARED HELPERS
  // ═══════════════════════════════════════════════════════════════════════════

  /// Scrollable section wrapper with consistent padding and max width.
  Widget _sectionScroll({required Widget child}) {
    return RefreshIndicator(
      onRefresh: _loadAll,
      color: _kPurple,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(AppDimensions.spacingLg),
        child: MaxContentWidth(
          maxWidth: 1100,
          child: child,
        ),
      ),
    );
  }

  Widget _sectionTitle(String title, String subtitle) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title,
            style: const TextStyle(
                fontWeight: FontWeight.bold,
                fontSize: 20,
                color: AppColors.textDark,
                letterSpacing: -0.3)),
        const SizedBox(height: 2),
        Text(subtitle,
            style: const TextStyle(
                fontSize: 13, color: AppColors.textMuted)),
      ],
    );
  }

  Widget _subHeading(String text) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 2),
      child: Text(text,
          style: const TextStyle(
              fontWeight: FontWeight.bold,
              fontSize: 14,
              color: AppColors.textBody)),
    );
  }

  /// Search + dropdown filter row.
  Widget _searchFilterBar({
    required String searchHint,
    required String searchValue,
    required ValueChanged<String> onSearch,
    required String filterValue,
    required List<DropdownMenuItem<String>> filterItems,
    required ValueChanged<String?> onFilter,
  }) {
    return Wrap(
      spacing: AppDimensions.spacingMd,
      runSpacing: AppDimensions.spacingSm,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        SizedBox(
          width: 300,
          child: _searchBar(hint: searchHint, value: searchValue, onChanged: onSearch),
        ),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
          decoration: BoxDecoration(
            color: AppColors.surfaceWhite,
            borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
            border: Border.all(color: AppColors.borderLight),
          ),
          child: DropdownButtonHideUnderline(
            child: DropdownButton<String>(
              value: filterValue,
              icon: const Icon(Icons.filter_list_rounded,
                  size: 18, color: AppColors.textMuted),
              style: const TextStyle(
                  color: AppColors.textDark,
                  fontSize: 13,
                  fontWeight: FontWeight.w500),
              items: filterItems,
              onChanged: onFilter,
            ),
          ),
        ),
      ],
    );
  }

  Widget _searchBar({
    required String hint,
    required String value,
    required ValueChanged<String> onChanged,
  }) {
    return TextField(
      controller: TextEditingController(text: value)
        ..selection =
            TextSelection.collapsed(offset: value.length),
      decoration: InputDecoration(
        hintText: hint,
        prefixIcon:
            const Icon(Icons.search_rounded, color: AppColors.textMuted),
        suffixIcon: value.isNotEmpty
            ? IconButton(
                icon: const Icon(Icons.clear_rounded,
                    size: 18, color: AppColors.textMuted),
                onPressed: () => onChanged(''),
              )
            : null,
        filled: true,
        fillColor: AppColors.surfaceWhite,
        contentPadding:
            const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
          borderSide: const BorderSide(color: AppColors.borderLight),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
          borderSide: const BorderSide(color: AppColors.borderLight),
        ),
      ),
      onChanged: onChanged,
    );
  }

  Widget _statusBadge(String label, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(AppDimensions.radiusPill),
        border: Border.all(color: color.withValues(alpha: 0.4)),
      ),
      child: Text(label,
          style: TextStyle(
              color: color,
              fontSize: 11,
              fontWeight: FontWeight.bold,
              letterSpacing: 0.2)),
    );
  }

  Widget _roleBadge(UserRole role) {
    final color = _roleColor(role);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(AppDimensions.radiusPill),
        border: Border.all(color: color.withValues(alpha: 0.4)),
      ),
      child: Text(role.toShortString(),
          style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.bold,
              color: color)),
    );
  }

  Widget _iconText(IconData icon, Color iconColor, String text) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 2),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: 2),
            child: Icon(icon, size: 13, color: iconColor),
          ),
          const SizedBox(width: 5),
          Expanded(
            child: Text(text,
                style: const TextStyle(
                    fontSize: 12, color: AppColors.textMuted)),
          ),
        ],
      ),
    );
  }

  Widget _labelValue(String label, String value, {Color? color}) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(label,
            style: const TextStyle(
                fontSize: 10, color: AppColors.textSubtle)),
        Text(value,
            style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.bold,
                color: color ?? AppColors.textDark)),
      ],
    );
  }

  /// Two-line route visualiser: origin → destination.
  Widget _routeColumn(String origin, String destination) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Padding(
              padding: EdgeInsets.only(top: 2),
              child: Icon(Icons.trip_origin,
                  size: 13, color: AppColors.successGreen),
            ),
            const SizedBox(width: 5),
            Expanded(
              child: Text(origin,
                  style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: AppColors.textDark)),
            ),
          ],
        ),
        Padding(
          padding: const EdgeInsets.only(left: 6),
          child: Container(height: 12, width: 1.5, color: AppColors.borderLight),
        ),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Padding(
              padding: EdgeInsets.only(top: 2),
              child:
                  Icon(Icons.location_on, size: 13, color: AppColors.errorRed),
            ),
            const SizedBox(width: 5),
            Expanded(
              child: Text(destination,
                  style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: AppColors.textDark)),
            ),
          ],
        ),
      ],
    );
  }

  // ── Colour helpers ────────────────────────────────────────────────────────

  Color _roleColor(UserRole role) {
    switch (role) {
      case UserRole.admin:
        return _kPurple;
      case UserRole.farmer:
        return AppColors.primaryGreen;
      case UserRole.agent:
        return AppColors.infoBlue;
      case UserRole.driver:
        return AppColors.warningAmber;
      case UserRole.receiver:
        return const Color(0xFF0D9488);
    }
  }

  Color _statusColor(String status) {
    switch (status.toUpperCase()) {
      case 'AVAILABLE':
      case 'ACCEPTED':
      case 'DELIVERED':
      case 'COMPLETED':
        return AppColors.successGreen;
      case 'ASSIGNED':
      case 'MATCHED':
        return AppColors.infoBlue;
      case 'RESERVED':
      case 'PENDING':
      case 'REQUESTED':
      case 'EN_ROUTE_PICKUP':
      case 'AT_PICKUP':
      case 'PICKED_UP':
        return AppColors.warningAmber;
      case 'SOLD':
      case 'IN_TRANSIT':
      case 'ARRIVED':
      case 'AT_DELIVERY':
        return AppColors.primaryGreen;
      case 'CANCELLED':
      case 'REJECTED':
      case 'MAINTENANCE':
      case 'EXPIRED':
        return AppColors.errorRed;
      default:
        return AppColors.textMuted;
    }
  }

  Color _conditionColor(String rating) {
    switch (rating.toUpperCase()) {
      case 'EXCELLENT':
        return AppColors.successGreen;
      case 'GOOD':
        return AppColors.infoBlue;
      case 'ACCEPTABLE':
        return AppColors.warningAmber;
      case 'DAMAGED':
        return AppColors.errorRed;
      default:
        return AppColors.textMuted;
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
// DISTRIBUTION BAR WIDGET  (pure layout, no external chart lib needed)
// ════════════════════════════════════════════════════════════════════════════

class _DistItem {
  final String label;
  final int count;
  final int total;
  final Color color;
  const _DistItem(this.label, this.count, this.total, this.color);
  double get ratio => total > 0 ? count / total : 0;
  String get pct => total > 0 ? '${(ratio * 100).round()}%' : '0%';
}

class _DistributionBar extends StatelessWidget {
  final String title;
  final List<_DistItem> items;
  const _DistributionBar({required this.title, required this.items});

  @override
  Widget build(BuildContext context) {
    // Only show items with count > 0
    final visible = items.where((i) => i.count > 0).toList();
    if (visible.isEmpty) return const SizedBox.shrink();

    return Container(
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      padding: const EdgeInsets.all(AppDimensions.spacingMd),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Stacked bar
          ClipRRect(
            borderRadius: BorderRadius.circular(AppDimensions.radiusPill),
            child: SizedBox(
              height: 14,
              child: Row(
                children: visible.map((item) {
                  return Flexible(
                    flex: item.count,
                    child: Container(color: item.color),
                  );
                }).toList(),
              ),
            ),
          ),
          const SizedBox(height: AppDimensions.spacingMd),
          // Legend
          Wrap(
            spacing: 14,
            runSpacing: 8,
            children: visible.map((item) {
              return Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 10,
                    height: 10,
                    decoration: BoxDecoration(
                      color: item.color,
                      borderRadius: BorderRadius.circular(3),
                    ),
                  ),
                  const SizedBox(width: 5),
                  Text(
                    '${item.label} (${item.count})',
                    style: const TextStyle(
                        fontSize: 12, color: AppColors.textBody),
                  ),
                ],
              );
            }).toList(),
          ),
        ],
      ),
    );
  }
}
