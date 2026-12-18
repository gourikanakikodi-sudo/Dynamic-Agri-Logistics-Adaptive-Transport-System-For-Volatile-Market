import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/trip.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';
import '../widgets/responsive_layout.dart';
import '../widgets/app_stat_card.dart';
import '../widgets/status_badge.dart';
import '../widgets/section_header.dart';
import '../widgets/app_empty_state.dart';
import '../widgets/app_error_state.dart';
import 'trip_detail_screen.dart';

class DriverDashboard extends StatefulWidget {
  const DriverDashboard({super.key});

  @override
  State<DriverDashboard> createState() => _DriverDashboardState();
}

class _DriverDashboardState extends State<DriverDashboard> {
  List<TripAssignment> _assignedTrips = [];
  bool _isLoading = false;
  String? _errorMessage;
  String _selectedFilter = 'ALL';

  @override
  void initState() {
    super.initState();
    _fetchAssignedTrips();
  }

  Future<void> _fetchAssignedTrips() async {
    final auth = Provider.of<AuthService>(context, listen: false);
    if (auth.token == null) {
      if (mounted) setState(() => _isLoading = false);
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final trips = await ApiService.getAssignedTrips(auth.token!);
      if (mounted) {
        setState(() {
          _assignedTrips = trips;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _errorMessage = e.toString().replaceAll('Exception: ', '');
        });
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  List<TripAssignment> get _filteredTrips {
    switch (_selectedFilter) {
      case 'ASSIGNED':
        return _assignedTrips.where((t) => t.status == 'ASSIGNED').toList();
      case 'ACCEPTED':
        return _assignedTrips.where((t) => t.status == 'ACCEPTED').toList();
      case 'PICKUP':
        return _assignedTrips
            .where((t) => t.status == 'EN_ROUTE_PICKUP' || t.status == 'AT_PICKUP' || t.status == 'PICKED_UP')
            .toList();
      case 'IN_TRANSIT':
        return _assignedTrips
            .where((t) =>
                t.status == 'IN_TRANSIT' ||
                t.status == 'ARRIVED' ||
                t.status == 'AT_DELIVERY')
            .toList();
      case 'DELIVERED':
        return _assignedTrips
            .where((t) => t.status == 'DELIVERED' || t.status == 'COMPLETED')
            .toList();
      default:
        return _assignedTrips;
    }
  }

  int get _countAssigned =>
      _assignedTrips.where((t) => t.status == 'ASSIGNED').length;

  int get _countPendingPickup => _assignedTrips
      .where((t) =>
          t.status == 'EN_ROUTE_PICKUP' ||
          t.status == 'AT_PICKUP' ||
          t.status == 'PICKED_UP')
      .length;

  int get _countActiveDeliveries => _assignedTrips
      .where((t) =>
          t.status == 'IN_TRANSIT' ||
          t.status == 'ARRIVED' ||
          t.status == 'AT_DELIVERY')
      .length;

  int get _countCompleted => _assignedTrips
      .where((t) => t.status == 'DELIVERED' || t.status == 'COMPLETED')
      .length;

  // Resolved availability based on current active trips
  String get _derivedAvailabilityStatus {
    if (_countActiveDeliveries > 0 || _countPendingPickup > 0) return 'IN_TRANSIT';
    if (_countAssigned > 0) return 'AVAILABLE';
    return 'AVAILABLE';
  }

  @override
  Widget build(BuildContext context) {
    final auth = Provider.of<AuthService>(context);
    final user = auth.currentUser;

    final assignedVehiclePlate = _assignedTrips.isNotEmpty
        ? (_assignedTrips.first.vehiclePlate ?? '')
        : '';
    final vehicleType = _assignedTrips.isNotEmpty
        ? (_assignedTrips.first.vehicleType ?? '')
        : '';

    return Scaffold(
      backgroundColor: AppColors.backgroundLight,
      appBar: AppBar(
        title: const Text('AgriMove Driver Console'),
        backgroundColor: AppColors.primaryGreen,
        foregroundColor: Colors.white,
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            tooltip: 'Refresh Trips',
            onPressed: _fetchAssignedTrips,
          ),
          IconButton(
            icon: const Icon(Icons.logout),
            tooltip: 'Sign Out',
            onPressed: () => _confirmLogout(context, auth),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _fetchAssignedTrips,
        color: AppColors.primaryGreen,
        child: SingleChildScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(AppDimensions.spacingMd),
          child: MaxContentWidth(
            maxWidth: 1100,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Driver Profile Card
                _buildDriverHeader(
                  user?.fullName ?? 'Driver',
                  user?.phone ?? '',
                  assignedVehiclePlate,
                  vehicleType,
                ),
                const SizedBox(height: AppDimensions.spacingMd),

                // Availability Status Card
                _buildAvailabilityCard(assignedVehiclePlate),
                const SizedBox(height: AppDimensions.spacingLg),

                // KPI Stat Cards Grid (4 Cards)
                _buildKpiGrid(),
                const SizedBox(height: AppDimensions.spacingLg),

                // Status Filter Chips
                _buildFilterBar(),
                const SizedBox(height: AppDimensions.spacingMd),

                // Trips Section
                _buildTripsList(),
                const SizedBox(height: AppDimensions.spacingXl),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildDriverHeader(
    String driverName,
    String driverPhone,
    String vehiclePlate,
    String vehicleType,
  ) {
    final statusColor = _derivedAvailabilityStatus == 'IN_TRANSIT'
        ? AppColors.warningAmber
        : AppColors.successGreen;
    final statusLabel = _derivedAvailabilityStatus == 'IN_TRANSIT'
        ? 'On Active Duty'
        : 'Available';

    return Container(
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [AppColors.secondaryGreen, AppColors.primaryGreen],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        boxShadow: AppShadows.cardShadow,
      ),
      padding: const EdgeInsets.all(AppDimensions.spacingLg),
      child: Row(
        children: [
          // Avatar
          Container(
            width: 64,
            height: 64,
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.18),
              shape: BoxShape.circle,
              border: Border.all(color: Colors.white38, width: 2),
            ),
            child: const Icon(Icons.local_shipping_outlined, color: Colors.white, size: 34),
          ),
          const SizedBox(width: AppDimensions.spacingLg),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Name + Role badge
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        driverName.isNotEmpty ? driverName : 'Driver',
                        style: const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.bold,
                          fontSize: 20,
                          letterSpacing: -0.2,
                        ),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.18),
                        borderRadius: BorderRadius.circular(AppDimensions.radiusSm),
                        border: Border.all(color: Colors.white38, width: 0.8),
                      ),
                      child: const Text(
                        'DRIVER',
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
                const SizedBox(height: 4),
                if (vehiclePlate.isNotEmpty)
                  Text(
                    'Vehicle: $vehiclePlate${vehicleType.isNotEmpty ? " ($vehicleType)" : ""}',
                    style: TextStyle(
                      color: Colors.white.withValues(alpha: 0.88),
                      fontSize: 13,
                    ),
                  ),
                if (driverPhone.isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Text(
                    driverPhone,
                    style: TextStyle(
                      color: Colors.white.withValues(alpha: 0.72),
                      fontSize: 12,
                    ),
                  ),
                ],
                const SizedBox(height: 6),
                // Availability pill
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: statusColor.withValues(alpha: 0.25),
                    borderRadius: BorderRadius.circular(AppDimensions.radiusPill),
                    border: Border.all(color: statusColor, width: 0.8),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.circle, size: 8, color: statusColor),
                      const SizedBox(width: 5),
                      Text(
                        statusLabel,
                        style: TextStyle(
                          color: statusColor,
                          fontWeight: FontWeight.bold,
                          fontSize: 10,
                          letterSpacing: 0.3,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildAvailabilityCard(String vehiclePlate) {
    final isActive = _derivedAvailabilityStatus != 'AVAILABLE' || _countAssigned > 0;

    return Container(
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      padding: const EdgeInsets.symmetric(
        horizontal: AppDimensions.spacingMd,
        vertical: AppDimensions.spacingSm,
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: isActive ? AppColors.accentSage : AppColors.surfaceMuted,
              borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
            ),
            child: Icon(
              isActive ? Icons.radio_button_checked : Icons.radio_button_off,
              color: isActive ? AppColors.primaryGreen : AppColors.textMuted,
              size: 20,
            ),
          ),
          const SizedBox(width: AppDimensions.spacingMd),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Fleet Dispatch Availability',
                  style: TextStyle(
                    fontWeight: FontWeight.bold,
                    fontSize: 14,
                    color: AppColors.textDark,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  vehiclePlate.isNotEmpty
                      ? '${_derivedAvailabilityStatus.replaceAll("_", " ")} • $vehiclePlate'
                      : _derivedAvailabilityStatus.replaceAll('_', ' '),
                  style: TextStyle(
                    color: isActive ? AppColors.primaryGreen : AppColors.textMuted,
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
          ),
          // Active trips summary badge
          if (_assignedTrips.isNotEmpty)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
              decoration: BoxDecoration(
                color: AppColors.accentSage,
                borderRadius: BorderRadius.circular(AppDimensions.radiusPill),
              ),
              child: Text(
                '${_assignedTrips.length} trip${_assignedTrips.length == 1 ? "" : "s"}',
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.bold,
                  color: AppColors.primaryGreen,
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildKpiGrid() {
    return ResponsiveGrid(
      mobileColumns: 2,
      tabletColumns: 2,
      desktopColumns: 4,
      spacing: AppDimensions.spacingMd,
      runSpacing: AppDimensions.spacingMd,
      children: [
        AppStatCard(
          title: 'Assigned Trips',
          value: '$_countAssigned',
          icon: Icons.assignment_outlined,
          color: AppColors.infoBlue,
          subtitle: 'Awaiting dispatch',
          onTap: () => setState(() => _selectedFilter = 'ASSIGNED'),
        ),
        AppStatCard(
          title: 'Pending Pickups',
          value: '$_countPendingPickup',
          icon: Icons.near_me_outlined,
          color: AppColors.warningAmber,
          subtitle: 'En route / at origin',
          onTap: () => setState(() => _selectedFilter = 'PICKUP'),
        ),
        AppStatCard(
          title: 'Active Deliveries',
          value: '$_countActiveDeliveries',
          icon: Icons.local_shipping_outlined,
          color: AppColors.primaryGreen,
          subtitle: 'Cargo in transit',
          onTap: () => setState(() => _selectedFilter = 'IN_TRANSIT'),
        ),
        AppStatCard(
          title: 'Completed',
          value: '$_countCompleted',
          icon: Icons.check_circle_outline,
          color: AppColors.successGreen,
          subtitle: 'Delivered & verified',
          onTap: () => setState(() => _selectedFilter = 'DELIVERED'),
        ),
      ],
    );
  }

  Widget _buildFilterBar() {
    final filters = [
      {'key': 'ALL', 'label': 'All (${_assignedTrips.length})'},
      {'key': 'ASSIGNED', 'label': 'Assigned ($_countAssigned)'},
      {'key': 'PICKUP', 'label': 'Pickups ($_countPendingPickup)'},
      {'key': 'IN_TRANSIT', 'label': 'In Transit ($_countActiveDeliveries)'},
      {'key': 'DELIVERED', 'label': 'Completed ($_countCompleted)'},
    ];

    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: filters.map((f) {
          final isSelected = _selectedFilter == f['key'];
          return Padding(
            padding: const EdgeInsets.only(right: 8),
            child: ChoiceChip(
              label: Text(
                f['label'] as String,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: isSelected ? FontWeight.bold : FontWeight.w500,
                  color: isSelected ? Colors.white : AppColors.textDark,
                ),
              ),
              selected: isSelected,
              selectedColor: AppColors.primaryGreen,
              backgroundColor: AppColors.surfaceWhite,
              side: BorderSide(
                color: isSelected ? AppColors.primaryGreen : AppColors.borderLight,
              ),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(AppDimensions.radiusPill),
              ),
              onSelected: (_) {
                setState(() => _selectedFilter = f['key'] as String);
              },
            ),
          );
        }).toList(),
      ),
    );
  }

  Widget _buildTripsList() {
    if (_isLoading) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 40),
        child: Center(child: CircularProgressIndicator(color: AppColors.primaryGreen)),
      );
    }

    if (_errorMessage != null) {
      return AppErrorState(
        title: 'Error Loading Assigned Trips',
        message: _errorMessage!,
        onRetry: _fetchAssignedTrips,
      );
    }

    final trips = _filteredTrips;

    if (trips.isEmpty) {
      return AppEmptyState(
        title: _selectedFilter == 'ALL'
            ? 'No Dispatched Trips'
            : 'No Trips in "${_selectedFilter.replaceAll("_", " ")}"',
        message: _selectedFilter == 'ALL'
            ? 'No trip assignments have been dispatched to your account yet.'
            : 'No trip assignments matched your selected status filter.',
        icon: Icons.local_shipping_outlined,
        actionLabel: _selectedFilter != 'ALL' ? 'Show All Trips' : null,
        onAction: _selectedFilter != 'ALL'
            ? () => setState(() => _selectedFilter = 'ALL')
            : null,
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SectionHeader(
          title: 'Work Orders (${trips.length})',
          subtitle: 'Select a trip to view details and update status',
        ),
        const SizedBox(height: AppDimensions.spacingSm),
        ListView.separated(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          itemCount: trips.length,
          separatorBuilder: (_, __) => const SizedBox(height: AppDimensions.spacingMd),
          itemBuilder: (ctx, idx) => _buildTripCard(trips[idx]),
        ),
      ],
    );
  }

  Widget _buildTripCard(TripAssignment trip) {
    final displayId = trip.id.length > 8
        ? trip.id.substring(0, 8).toUpperCase()
        : trip.id.toUpperCase();

    // Format assigned date for display
    String scheduledDate = '';
    if (trip.assignedAt.isNotEmpty) {
      try {
        final dt = DateTime.parse(trip.assignedAt);
        scheduledDate =
            '${dt.day.toString().padLeft(2, "0")}/${dt.month.toString().padLeft(2, "0")}/${dt.year}';
      } catch (_) {
        scheduledDate = trip.assignedAt.substring(0, 10);
      }
    }

    return Container(
      key: Key('trip-card-${trip.id}'),
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
          onTap: () async {
            await Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => TripDetailScreen(trip: trip)),
            );
            _fetchAssignedTrips();
          },
          child: Padding(
            padding: const EdgeInsets.all(AppDimensions.spacingLg),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Top: Trip ID + Status badge
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Row(
                      children: [
                        Container(
                          padding: const EdgeInsets.all(6),
                          decoration: BoxDecoration(
                            color: AppColors.accentSage,
                            borderRadius: BorderRadius.circular(AppDimensions.radiusSm),
                          ),
                          child: const Icon(
                            Icons.inventory_2_outlined,
                            color: AppColors.primaryGreen,
                            size: 16,
                          ),
                        ),
                        const SizedBox(width: 8),
                        Text(
                          'TRIP #$displayId',
                          style: const TextStyle(
                            fontWeight: FontWeight.bold,
                            color: AppColors.primaryGreen,
                            fontSize: 14,
                            fontFamily: 'monospace',
                          ),
                        ),
                      ],
                    ),
                    StatusBadge(status: trip.status),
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
                        '${trip.cropName ?? "Agricultural Produce"} • ${(trip.totalWeightKg ?? 0).toStringAsFixed(0)} kg',
                        style: const TextStyle(
                          fontWeight: FontWeight.bold,
                          fontSize: 14,
                          color: AppColors.textDark,
                        ),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),

                // Route representation
                Container(
                  padding: const EdgeInsets.all(AppDimensions.spacingSm),
                  decoration: BoxDecoration(
                    color: AppColors.backgroundLight,
                    borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
                  ),
                  child: Column(
                    children: [
                      Row(
                        children: [
                          const Icon(Icons.trip_origin, size: 14, color: AppColors.successGreen),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              trip.origin ?? '—',
                              style: const TextStyle(
                                fontSize: 12,
                                color: AppColors.textDark,
                                fontWeight: FontWeight.w500,
                              ),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ],
                      ),
                      Padding(
                        padding: const EdgeInsets.only(left: 6),
                        child: Align(
                          alignment: Alignment.centerLeft,
                          child: Container(height: 10, width: 2, color: AppColors.borderLight),
                        ),
                      ),
                      Row(
                        children: [
                          const Icon(Icons.location_on, size: 14, color: AppColors.errorRed),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              trip.destination ?? '—',
                              style: const TextStyle(
                                fontSize: 12,
                                color: AppColors.textDark,
                                fontWeight: FontWeight.w500,
                              ),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 10),

                // Meta row: Vehicle plate + scheduled date
                Row(
                  children: [
                    if (trip.vehiclePlate != null && trip.vehiclePlate!.isNotEmpty) ...[
                      const Icon(Icons.local_shipping, size: 14, color: AppColors.textMuted),
                      const SizedBox(width: 4),
                      Text(
                        trip.vehiclePlate!,
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppColors.textMuted,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      const SizedBox(width: 12),
                    ],
                    if (scheduledDate.isNotEmpty) ...[
                      const Icon(Icons.calendar_today_outlined, size: 13, color: AppColors.textMuted),
                      const SizedBox(width: 4),
                      Text(
                        scheduledDate,
                        style: const TextStyle(fontSize: 12, color: AppColors.textMuted),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 14),

                // Footer: Fare + action button
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Driver Fare',
                          style: TextStyle(fontSize: 11, color: AppColors.textMuted),
                        ),
                        Text(
                          '₹${trip.price.toStringAsFixed(0)}',
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                            color: AppColors.primaryGreen,
                          ),
                        ),
                      ],
                    ),
                    ElevatedButton.icon(
                      onPressed: () async {
                        await Navigator.push(
                          context,
                          MaterialPageRoute(
                            builder: (_) => TripDetailScreen(trip: trip),
                          ),
                        );
                        _fetchAssignedTrips();
                      },
                      icon: const Icon(Icons.play_circle_outline, size: 16),
                      label: Text(_getCardActionLabel(trip.status)),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: _getCardActionColor(trip.status),
                        foregroundColor: Colors.white,
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                        textStyle: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
                        ),
                      ),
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

  String _getCardActionLabel(String status) {
    switch (status) {
      case 'ASSIGNED':
        return 'Start Trip';
      case 'EN_ROUTE_PICKUP':
        return 'At Pickup?';
      case 'AT_PICKUP':
      case 'PICKED_UP':
        return 'In Transit';
      case 'IN_TRANSIT':
        return 'Track Trip';
      case 'ARRIVED':
      case 'AT_DELIVERY':
        return 'Confirm Delivery';
      case 'DELIVERED':
      case 'COMPLETED':
        return 'View Summary';
      default:
        return 'View Trip';
    }
  }

  Color _getCardActionColor(String status) {
    switch (status) {
      case 'DELIVERED':
      case 'COMPLETED':
        return AppColors.successGreen;
      case 'IN_TRANSIT':
      case 'ARRIVED':
      case 'AT_DELIVERY':
        return AppColors.infoBlue;
      default:
        return AppColors.primaryGreen;
    }
  }

  void _confirmLogout(BuildContext context, AuthService auth) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Sign Out'),
        content: const Text('Are you sure you want to log out of your driver console?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () {
              Navigator.pop(ctx);
              auth.logout();
            },
            style: ElevatedButton.styleFrom(
              backgroundColor: AppColors.errorRed,
              foregroundColor: Colors.white,
            ),
            child: const Text('Logout'),
          ),
        ],
      ),
    );
  }
}
