import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/trip.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';
import '../widgets/widgets.dart';
import 'delivery_confirmation_modal.dart';
import 'live_tracking_screen.dart';

class ReceiverDashboard extends StatefulWidget {
  const ReceiverDashboard({super.key});

  @override
  State<ReceiverDashboard> createState() => _ReceiverDashboardState();
}

class _ReceiverDashboardState extends State<ReceiverDashboard>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;

  List<Map<String, dynamic>> _incomingShipments = [];
  bool _loadingIncoming = false;
  String? _incomingError;

  List<DeliveryConfirmation> _historyLogs = [];
  bool _loadingHistory = false;
  String? _historyError;

  String _incomingFilter = 'ALL';

  final TextEditingController _searchController = TextEditingController();
  String _searchQuery = '';

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    _searchController.addListener(() {
      if (mounted) setState(() => _searchQuery = _searchController.text.toLowerCase());
    });
    _loadAll();
  }

  @override
  void dispose() {
    _tabController.dispose();
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _loadAll() async {
    await Future.wait([_loadIncoming(), _loadHistory()]);
  }

  Future<void> _loadIncoming() async {
    final auth = Provider.of<AuthService>(context, listen: false);
    if (auth.token == null) return;
    setState(() {
      _loadingIncoming = true;
      _incomingError = null;
    });
    try {
      final data = await ApiService.getIncomingDeliveries(auth.token!);
      if (mounted) setState(() => _incomingShipments = data);
    } catch (e) {
      if (mounted) {
        setState(() => _incomingError = e.toString().replaceAll('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _loadingIncoming = false);
    }
  }

  Future<void> _loadHistory() async {
    final auth = Provider.of<AuthService>(context, listen: false);
    if (auth.token == null) return;
    setState(() {
      _loadingHistory = true;
      _historyError = null;
    });
    try {
      final data = await ApiService.getDeliveryHistory(auth.token!);
      if (mounted) setState(() => _historyLogs = data);
    } catch (e) {
      if (mounted) {
        setState(() => _historyError = e.toString().replaceAll('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => _loadingHistory = false);
    }
  }

  // ── KPI counters ──────────────────────────────────────────────────────────

  int get _countExpected => _incomingShipments
      .where((s) => s['status'] == 'ASSIGNED' || s['status'] == 'EN_ROUTE_PICKUP')
      .length;

  int get _countInTransit => _incomingShipments
      .where((s) =>
          s['status'] == 'IN_TRANSIT' ||
          s['status'] == 'PICKED_UP' ||
          s['status'] == 'AT_PICKUP')
      .length;

  int get _countArrived => _incomingShipments
      .where((s) => s['status'] == 'ARRIVED' || s['status'] == 'AT_DELIVERY')
      .length;

  // ── Filtered incoming list ────────────────────────────────────────────────

  List<Map<String, dynamic>> get _filteredIncoming {
    switch (_incomingFilter) {
      case 'EXPECTED':
        return _incomingShipments
            .where((s) =>
                s['status'] == 'ASSIGNED' || s['status'] == 'EN_ROUTE_PICKUP')
            .toList();
      case 'IN_TRANSIT':
        return _incomingShipments
            .where((s) =>
                s['status'] == 'IN_TRANSIT' ||
                s['status'] == 'PICKED_UP' ||
                s['status'] == 'AT_PICKUP')
            .toList();
      case 'ARRIVED':
        return _incomingShipments
            .where((s) =>
                s['status'] == 'ARRIVED' || s['status'] == 'AT_DELIVERY')
            .toList();
      default:
        return _incomingShipments;
    }
  }

  // ── Filtered history list ─────────────────────────────────────────────────

  List<DeliveryConfirmation> get _filteredHistory {
    if (_searchQuery.isEmpty) return _historyLogs;
    return _historyLogs.where((c) {
      final crop = (c.cropName ?? '').toLowerCase();
      final driver = (c.driverName ?? '').toLowerCase();
      final plate = (c.vehiclePlate ?? '').toLowerCase();
      final origin = (c.origin ?? '').toLowerCase();
      return crop.contains(_searchQuery) ||
          driver.contains(_searchQuery) ||
          plate.contains(_searchQuery) ||
          origin.contains(_searchQuery);
    }).toList();
  }

  bool get _isRefreshing => _loadingIncoming || _loadingHistory;

  void _openConfirmationModal(Map<String, dynamic> shipment) {
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (_) => DeliveryConfirmationModal(
        delivery: shipment,
        onConfirmed: _loadAll,
      ),
    );
  }

  void _openTracking(String tripId) {
    Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => LiveTrackingScreen(tripId: tripId)),
    );
  }

  void _confirmLogout(BuildContext ctx, AuthService auth) {
    showDialog(
      context: ctx,
      builder: (dialogCtx) => AlertDialog(
        title: const Text('Sign Out'),
        content: const Text(
            'Are you sure you want to log out of your receiver console?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogCtx),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.errorRed,
                foregroundColor: Colors.white),
            onPressed: () {
              Navigator.pop(dialogCtx);
              auth.logout();
            },
            child: const Text('Logout'),
          ),
        ],
      ),
    );
  }

  // ════════════════════════════════════════════════════════════════════════
  // BUILD
  // ════════════════════════════════════════════════════════════════════════

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthService>(context);
    final user = auth.currentUser;

    return Scaffold(
      backgroundColor: AppColors.backgroundLight,
      appBar: AppBar(
        title: const Text('Receiver Hub'),
        backgroundColor: AppColors.primaryGreen,
        foregroundColor: Colors.white,
        bottom: TabBar(
          controller: _tabController,
          indicatorColor: AppColors.warningAmber,
          labelColor: Colors.white,
          unselectedLabelColor: Colors.white70,
          tabs: [
            Tab(
              icon: const Icon(Icons.local_shipping_outlined, size: 18),
              text: 'Incoming (${_incomingShipments.length})',
            ),
            Tab(
              icon: const Icon(Icons.verified_outlined, size: 18),
              text: 'History (${_historyLogs.length})',
            ),
          ],
        ),
        actions: [
          // Always show the refresh icon — spinner state is shown inside body tabs
          IconButton(
            icon: const Icon(Icons.refresh),
            tooltip: 'Refresh',
            onPressed: _isRefreshing ? null : _loadAll,
          ),
          IconButton(
            icon: const Icon(Icons.logout),
            tooltip: 'Sign Out',
            onPressed: () => _confirmLogout(context, auth),
          ),
        ],
      ),
      body: Column(
        children: [
          // Profile header (non-scrolling)
          _buildProfileHeader(user?.fullName, user?.phone),

          // KPI strip (non-scrolling)
          Padding(
            padding: const EdgeInsets.fromLTRB(
                AppDimensions.spacingMd,
                AppDimensions.spacingMd,
                AppDimensions.spacingMd,
                0),
            child: MaxContentWidth(
              maxWidth: 1100,
              child: _buildKpiGrid(),
            ),
          ),

          const SizedBox(height: AppDimensions.spacingMd),

          // Tab content (scrolls independently per tab)
          Expanded(
            child: TabBarView(
              controller: _tabController,
              children: [
                _buildIncomingTab(),
                _buildHistoryTab(),
              ],
            ),
          ),
        ],
      ),
    );
  }

  // ─── Profile header ───────────────────────────────────────────────────────

  Widget _buildProfileHeader(String? fullName, String? phone) {
    return Container(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          colors: [AppColors.secondaryGreen, AppColors.primaryGreen],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
      ),
      padding: const EdgeInsets.fromLTRB(
          AppDimensions.spacingLg,
          AppDimensions.spacingMd,
          AppDimensions.spacingLg,
          AppDimensions.spacingMd),
      child: MaxContentWidth(
        maxWidth: 1100,
        child: Row(
          children: [
            Container(
              width: 56,
              height: 56,
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.18),
                shape: BoxShape.circle,
                border: Border.all(color: Colors.white38, width: 2),
              ),
              child: const Icon(Icons.warehouse_outlined,
                  color: Colors.white, size: 28),
            ),
            const SizedBox(width: AppDimensions.spacingMd),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          fullName?.isNotEmpty == true ? fullName! : 'Receiver',
                          style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.bold,
                            fontSize: 18,
                            letterSpacing: -0.2,
                          ),
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 8, vertical: 2),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.18),
                          borderRadius:
                              BorderRadius.circular(AppDimensions.radiusSm),
                          border:
                              Border.all(color: Colors.white38, width: 0.8),
                        ),
                        child: const Text(
                          'RECEIVER',
                          style: TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.bold,
                            fontSize: 10,
                            letterSpacing: 0.5,
                          ),
                        ),
                      ),
                    ],
                  ),
                  if (phone != null && phone.isNotEmpty) ...[
                    const SizedBox(height: 2),
                    Text(
                      phone,
                      style: TextStyle(
                          color: Colors.white.withValues(alpha: 0.75),
                          fontSize: 12),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  // ─── KPI grid ─────────────────────────────────────────────────────────────

  Widget _buildKpiGrid() {
    return ResponsiveGrid(
      mobileColumns: 2,
      tabletColumns: 2,
      desktopColumns: 4,
      spacing: AppDimensions.spacingMd,
      runSpacing: AppDimensions.spacingMd,
      children: [
        AppStatCard(
          title: 'Expected',
          value: '$_countExpected',
          icon: Icons.schedule_outlined,
          color: AppColors.warningAmber,
          subtitle: 'Assigned / en route',
          onTap: () => setState(() => _incomingFilter = 'EXPECTED'),
        ),
        AppStatCard(
          title: 'In Transit',
          value: '$_countInTransit',
          icon: Icons.local_shipping_outlined,
          color: AppColors.infoBlue,
          subtitle: 'Cargo on the road',
          onTap: () => setState(() => _incomingFilter = 'IN_TRANSIT'),
        ),
        AppStatCard(
          title: 'Arrived',
          value: '$_countArrived',
          icon: Icons.location_on_outlined,
          color: AppColors.primaryGreen,
          subtitle: 'At delivery point',
          onTap: () => setState(() => _incomingFilter = 'ARRIVED'),
        ),
        AppStatCard(
          title: 'Confirmed',
          value: '${_historyLogs.length}',
          icon: Icons.verified_outlined,
          color: AppColors.successGreen,
          subtitle: 'Receipts verified',
          onTap: () => _tabController.animateTo(1),
        ),
      ],
    );
  }

  // ════════════════════════════════════════════════════════════════════════
  // INCOMING SHIPMENTS TAB
  // ════════════════════════════════════════════════════════════════════════

  Widget _buildIncomingTab() {
    return RefreshIndicator(
      onRefresh: _loadIncoming,
      color: AppColors.primaryGreen,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(AppDimensions.spacingMd),
        child: MaxContentWidth(
          maxWidth: 1100,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _buildIncomingFilterBar(),
              const SizedBox(height: AppDimensions.spacingMd),
              _buildIncomingContent(),
              const SizedBox(height: AppDimensions.spacingXl),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildIncomingFilterBar() {
    final filters = [
      {'key': 'ALL', 'label': 'All (${_incomingShipments.length})'},
      {'key': 'EXPECTED', 'label': 'Expected ($_countExpected)'},
      {'key': 'IN_TRANSIT', 'label': 'In Transit ($_countInTransit)'},
      {'key': 'ARRIVED', 'label': 'Arrived ($_countArrived)'},
    ];

    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: filters.map((f) {
          final isSelected = _incomingFilter == f['key'];
          return Padding(
            padding: const EdgeInsets.only(right: 8),
            child: ChoiceChip(
              label: Text(
                f['label'] as String,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight:
                      isSelected ? FontWeight.bold : FontWeight.w500,
                  color: isSelected ? Colors.white : AppColors.textDark,
                ),
              ),
              selected: isSelected,
              selectedColor: AppColors.primaryGreen,
              backgroundColor: AppColors.surfaceWhite,
              side: BorderSide(
                  color: isSelected
                      ? AppColors.primaryGreen
                      : AppColors.borderLight),
              shape: RoundedRectangleBorder(
                  borderRadius:
                      BorderRadius.circular(AppDimensions.radiusPill)),
              onSelected: (_) =>
                  setState(() => _incomingFilter = f['key'] as String),
            ),
          );
        }).toList(),
      ),
    );
  }

  Widget _buildIncomingContent() {
    if (_loadingIncoming) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 48),
        child: Center(
            child: CircularProgressIndicator(color: AppColors.primaryGreen)),
      );
    }

    if (_incomingError != null) {
      return AppErrorState(
        title: 'Error Loading Shipments',
        message: _incomingError!,
        onRetry: _loadIncoming,
      );
    }

    final list = _filteredIncoming;

    if (list.isEmpty) {
      return AppEmptyState(
        title: _incomingFilter == 'ALL'
            ? 'No Incoming Shipments'
            : 'No Shipments in "${_incomingFilter.replaceAll("_", " ")}"',
        message: _incomingFilter == 'ALL'
            ? 'No active shipments are currently en route to your receiving hub.'
            : 'No shipments match the selected status filter.',
        icon: Icons.local_shipping_outlined,
        actionLabel:
            _incomingFilter != 'ALL' ? 'Show All Shipments' : null,
        onAction: _incomingFilter != 'ALL'
            ? () => setState(() => _incomingFilter = 'ALL')
            : null,
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SectionHeader(
          title: 'Incoming Shipments (${list.length})',
          subtitle: 'Shipments dispatched to your receiving hub',
        ),
        const SizedBox(height: AppDimensions.spacingSm),
        ListView.separated(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          itemCount: list.length,
          separatorBuilder: (_, __) =>
              const SizedBox(height: AppDimensions.spacingMd),
          itemBuilder: (_, idx) => _buildShipmentCard(list[idx]),
        ),
      ],
    );
  }

  Widget _buildShipmentCard(Map<String, dynamic> s) {
    final String tripId = s['tripId'] ?? s['id'] ?? '';
    final String bookingId = s['bookingId'] ?? '';
    final String cropName = s['cropName'] ?? 'Agricultural Produce';
    final double weight = (s['totalWeightKg'] as num?)?.toDouble() ?? 0.0;
    final String origin = s['origin'] ?? '—';
    final String destination = s['destination'] ?? '—';
    final String driverName = s['driverName'] ?? '—';
    final String driverPhone = s['driverPhone'] ?? '';
    final String vehiclePlate = s['vehiclePlate'] ?? '—';
    final String vehicleType = s['vehicleType'] ?? '';
    final String status = s['status'] ?? 'ASSIGNED';
    final String assignedAt = s['assignedAt'] ?? '';

    final displayTripId = tripId.length > 8
        ? tripId.substring(0, 8).toUpperCase()
        : tripId.toUpperCase();
    final displayBookingId = bookingId.length > 8
        ? bookingId.substring(0, 8).toUpperCase()
        : bookingId.toUpperCase();

    String assignedDateStr = '';
    if (assignedAt.isNotEmpty) {
      try {
        final dt = DateTime.parse(assignedAt);
        assignedDateStr =
            '${dt.day.toString().padLeft(2, "0")}/${dt.month.toString().padLeft(2, "0")}/${dt.year}';
      } catch (_) {
        if (assignedAt.length >= 10) {
          assignedDateStr = assignedAt.substring(0, 10);
        }
      }
    }

    final bool canConfirm =
        status == 'ARRIVED' || status == 'AT_DELIVERY' || status == 'DELIVERED';

    return Container(
      key: Key('shipment-card-$tripId'),
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      child: Padding(
        padding: const EdgeInsets.all(AppDimensions.spacingLg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Header: IDs + status badge
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(6),
                        decoration: BoxDecoration(
                          color: AppColors.accentSage,
                          borderRadius:
                              BorderRadius.circular(AppDimensions.radiusSm),
                        ),
                        child: const Icon(Icons.inventory_2_outlined,
                            color: AppColors.primaryGreen, size: 16),
                      ),
                      const SizedBox(width: 8),
                      Flexible(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            if (displayTripId.isNotEmpty)
                              Text(
                                'TRIP #$displayTripId',
                                style: const TextStyle(
                                  fontWeight: FontWeight.bold,
                                  fontSize: 13,
                                  color: AppColors.primaryGreen,
                                  fontFamily: 'monospace',
                                ),
                              ),
                            if (displayBookingId.isNotEmpty)
                              Text(
                                'BK #$displayBookingId',
                                style: const TextStyle(
                                    fontSize: 11, color: AppColors.textMuted),
                              ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                StatusBadge(status: status),
              ],
            ),
            const Divider(height: 20, color: AppColors.borderLight),

            // Crop & weight
            Row(
              children: [
                const Icon(Icons.eco, color: AppColors.successGreen, size: 16),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    '$cropName • ${weight.toStringAsFixed(0)} kg',
                    style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 14,
                        color: AppColors.textDark),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),

            // Route
            Container(
              padding: const EdgeInsets.all(AppDimensions.spacingSm),
              decoration: BoxDecoration(
                color: AppColors.backgroundLight,
                borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
              ),
              child: Column(
                children: [
                  _routeRow(Icons.trip_origin, AppColors.successGreen, origin),
                  Padding(
                    padding: const EdgeInsets.only(left: 6),
                    child: Align(
                      alignment: Alignment.centerLeft,
                      child: Container(
                          height: 10, width: 2, color: AppColors.borderLight),
                    ),
                  ),
                  _routeRow(Icons.location_on, AppColors.errorRed, destination),
                ],
              ),
            ),
            const SizedBox(height: 10),

            // Driver + vehicle meta
            Wrap(
              spacing: 12,
              runSpacing: 4,
              children: [
                if (driverName.isNotEmpty && driverName != '—')
                  _metaChip(Icons.person_outline_rounded, driverName),
                if (driverPhone.isNotEmpty)
                  _metaChip(Icons.phone_outlined, driverPhone,
                      color: AppColors.infoBlue),
                if (vehiclePlate.isNotEmpty && vehiclePlate != '—')
                  _metaChip(
                      Icons.local_shipping_outlined,
                      vehicleType.isNotEmpty
                          ? '$vehiclePlate · $vehicleType'
                          : vehiclePlate),
                if (assignedDateStr.isNotEmpty)
                  _metaChip(Icons.calendar_today_outlined, assignedDateStr),
              ],
            ),
            const SizedBox(height: 14),

            // Action buttons
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed:
                        tripId.isNotEmpty ? () => _openTracking(tripId) : null,
                    icon: const Icon(Icons.map_outlined, size: 16),
                    label: const Text('Track'),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: AppColors.primaryGreen,
                      side: const BorderSide(color: AppColors.primaryGreen),
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      textStyle: const TextStyle(
                          fontSize: 13, fontWeight: FontWeight.w600),
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: ElevatedButton.icon(
                    onPressed:
                        canConfirm ? () => _openConfirmationModal(s) : null,
                    icon: Icon(
                      canConfirm
                          ? Icons.check_circle_outline_rounded
                          : Icons.hourglass_top_outlined,
                      size: 16,
                    ),
                    label: Text(canConfirm ? 'Confirm Receipt' : 'Awaiting'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: canConfirm
                          ? AppColors.primaryGreen
                          : AppColors.surfaceMuted,
                      foregroundColor:
                          canConfirm ? Colors.white : AppColors.textMuted,
                      disabledBackgroundColor: AppColors.surfaceMuted,
                      disabledForegroundColor: AppColors.textMuted,
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      textStyle: const TextStyle(
                          fontSize: 13, fontWeight: FontWeight.w600),
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _routeRow(IconData icon, Color color, String text) {
    return Row(
      children: [
        Icon(icon, size: 13, color: color),
        const SizedBox(width: 6),
        Expanded(
          child: Text(text,
              style: const TextStyle(
                  fontSize: 12,
                  color: AppColors.textDark,
                  fontWeight: FontWeight.w500),
              maxLines: 1,
              overflow: TextOverflow.ellipsis),
        ),
      ],
    );
  }

  Widget _metaChip(IconData icon, String label, {Color? color}) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 13, color: color ?? AppColors.textMuted),
        const SizedBox(width: 4),
        Text(label,
            style: TextStyle(
                fontSize: 12,
                color: color ?? AppColors.textMuted,
                fontWeight:
                    color != null ? FontWeight.w600 : FontWeight.normal)),
      ],
    );
  }

  // ════════════════════════════════════════════════════════════════════════
  // DELIVERY HISTORY TAB
  // ════════════════════════════════════════════════════════════════════════

  Widget _buildHistoryTab() {
    return RefreshIndicator(
      onRefresh: _loadHistory,
      color: AppColors.primaryGreen,
      child: SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(AppDimensions.spacingMd),
        child: MaxContentWidth(
          maxWidth: 1100,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Search bar
              TextField(
                controller: _searchController,
                decoration: InputDecoration(
                  hintText: 'Search by crop, driver, vehicle or origin…',
                  prefixIcon: const Icon(Icons.search_rounded,
                      color: AppColors.primaryGreen),
                  suffixIcon: _searchQuery.isNotEmpty
                      ? IconButton(
                          icon: const Icon(Icons.clear_rounded,
                              color: AppColors.textMuted),
                          onPressed: () => _searchController.clear(),
                        )
                      : null,
                  filled: true,
                  fillColor: AppColors.surfaceWhite,
                  border: OutlineInputBorder(
                    borderRadius:
                        BorderRadius.circular(AppDimensions.radiusMd),
                    borderSide:
                        const BorderSide(color: AppColors.borderLight),
                  ),
                  enabledBorder: OutlineInputBorder(
                    borderRadius:
                        BorderRadius.circular(AppDimensions.radiusMd),
                    borderSide:
                        const BorderSide(color: AppColors.borderLight),
                  ),
                  contentPadding: const EdgeInsets.symmetric(
                      horizontal: 16, vertical: 12),
                ),
              ),
              const SizedBox(height: AppDimensions.spacingMd),
              _buildHistoryContent(),
              const SizedBox(height: AppDimensions.spacingXl),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildHistoryContent() {
    if (_loadingHistory) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 48),
        child: Center(
            child: CircularProgressIndicator(color: AppColors.primaryGreen)),
      );
    }

    if (_historyError != null) {
      return AppErrorState(
        title: 'Error Loading History',
        message: _historyError!,
        onRetry: _loadHistory,
      );
    }

    final list = _filteredHistory;

    if (list.isEmpty) {
      return AppEmptyState(
        title: _searchQuery.isNotEmpty
            ? 'No results for "$_searchQuery"'
            : 'No Delivery History',
        message: _searchQuery.isNotEmpty
            ? 'Try a different search term.'
            : 'Confirmed deliveries will appear here once you have received and verified shipments.',
        icon: Icons.history_edu_outlined,
        actionLabel: _searchQuery.isNotEmpty ? 'Clear Search' : null,
        onAction:
            _searchQuery.isNotEmpty ? () => _searchController.clear() : null,
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SectionHeader(
          title: 'Delivery History (${list.length})',
          subtitle: 'Confirmed receipts in reverse-chronological order',
        ),
        const SizedBox(height: AppDimensions.spacingSm),
        ListView.separated(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          itemCount: list.length,
          separatorBuilder: (_, __) =>
              const SizedBox(height: AppDimensions.spacingMd),
          itemBuilder: (_, idx) => _buildHistoryCard(list[idx]),
        ),
      ],
    );
  }

  Widget _buildHistoryCard(DeliveryConfirmation conf) {
    String confirmedStr = conf.confirmedAt;
    if (confirmedStr.length >= 16) {
      confirmedStr = confirmedStr.substring(0, 16).replaceFirst('T', '  ');
    }

    final bool hasVariance = conf.expectedQuantityKg != null &&
        (conf.receivedQuantity - conf.expectedQuantityKg!).abs() > 0.5;
    final double variancePct =
        (conf.expectedQuantityKg != null && conf.expectedQuantityKg! > 0)
            ? ((conf.receivedQuantity - conf.expectedQuantityKg!) /
                    conf.expectedQuantityKg! *
                    100)
                .abs()
            : 0.0;

    return Container(
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(
          color: conf.conditionRating == 'DAMAGED'
              ? AppColors.errorRed.withValues(alpha: 0.35)
              : AppColors.borderLight,
        ),
        boxShadow: AppShadows.cardShadow,
      ),
      child: Padding(
        padding: const EdgeInsets.all(AppDimensions.spacingLg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Header: crop + condition badge
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Row(
                    children: [
                      const Icon(Icons.eco,
                          color: AppColors.successGreen, size: 18),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          conf.cropName ?? 'Agricultural Produce',
                          style: const TextStyle(
                              fontWeight: FontWeight.bold,
                              fontSize: 15,
                              color: AppColors.textDark),
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ],
                  ),
                ),
                StatusBadge(status: conf.conditionRating),
              ],
            ),
            const Divider(height: 20, color: AppColors.borderLight),

            // Quantity row
            Row(
              children: [
                Expanded(
                  child: _historyInfoRow(
                      Icons.scale_rounded,
                      AppColors.primaryGreen,
                      'Received',
                      '${conf.receivedQuantity.toStringAsFixed(0)} kg'),
                ),
                if (conf.expectedQuantityKg != null)
                  Expanded(
                    child: _historyInfoRow(
                        Icons.straighten_rounded,
                        AppColors.textMuted,
                        'Expected',
                        '${conf.expectedQuantityKg!.toStringAsFixed(0)} kg'),
                  ),
              ],
            ),

            // Variance warning
            if (hasVariance) ...[
              const SizedBox(height: 6),
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: AppColors.warningLight,
                  borderRadius:
                      BorderRadius.circular(AppDimensions.radiusSm),
                  border: Border.all(
                      color: AppColors.warningAmber.withValues(alpha: 0.4)),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.warning_amber_rounded,
                        size: 13, color: AppColors.warningAmber),
                    const SizedBox(width: 5),
                    Text(
                      '${variancePct.toStringAsFixed(1)}% quantity variance',
                      style: const TextStyle(
                          fontSize: 11,
                          color: AppColors.warningAmber,
                          fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
              ),
            ],

            const SizedBox(height: 10),

            if (conf.driverName != null && conf.driverName!.isNotEmpty)
              _historyInfoRow(Icons.person_outline_rounded, AppColors.textMuted,
                  'Driver', conf.driverName!),
            if (conf.vehiclePlate != null && conf.vehiclePlate!.isNotEmpty)
              _historyInfoRow(Icons.local_shipping_outlined, AppColors.textMuted,
                  'Vehicle', conf.vehiclePlate!),

            if (conf.origin != null && conf.destination != null) ...[
              const SizedBox(height: 4),
              Row(
                children: [
                  const Icon(Icons.route_outlined,
                      size: 14, color: AppColors.textMuted),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      '${conf.origin} ➔ ${conf.destination}',
                      style:
                          const TextStyle(fontSize: 12, color: AppColors.textMuted),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ],
              ),
            ],

            const SizedBox(height: 8),

            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Row(
                  children: [
                    const Icon(Icons.access_time_rounded,
                        size: 13, color: AppColors.textSubtle),
                    const SizedBox(width: 4),
                    Text(confirmedStr,
                        style: const TextStyle(
                            fontSize: 11, color: AppColors.textSubtle)),
                  ],
                ),
                if (conf.receiverName != null && conf.receiverName!.isNotEmpty)
                  Text(conf.receiverName!,
                      style: const TextStyle(
                          fontSize: 11,
                          color: AppColors.primaryGreen,
                          fontWeight: FontWeight.w600)),
              ],
            ),

            if (conf.issueNotes != null && conf.issueNotes!.isNotEmpty) ...[
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: AppColors.errorLight,
                  borderRadius:
                      BorderRadius.circular(AppDimensions.radiusSm),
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
                      child: Text(
                        conf.issueNotes!,
                        style: const TextStyle(
                            fontSize: 12,
                            color: AppColors.errorRed,
                            fontStyle: FontStyle.italic),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _historyInfoRow(
      IconData icon, Color iconColor, String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: iconColor),
          const SizedBox(width: 6),
          Text('$label: ',
              style:
                  const TextStyle(fontSize: 12, color: AppColors.textMuted)),
          Text(value,
              style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: AppColors.textDark)),
        ],
      ),
    );
  }
}
