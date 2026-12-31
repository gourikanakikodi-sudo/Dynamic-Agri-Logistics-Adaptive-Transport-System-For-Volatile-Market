import 'package:flutter/material.dart';
import '../widgets/shipment_map.dart';
import 'package:provider/provider.dart';
import '../models/trip.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';
import '../widgets/responsive_layout.dart';
import '../widgets/status_badge.dart';
import '../widgets/section_header.dart';
import '../widgets/app_empty_state.dart';
import '../widgets/app_error_state.dart';

class LiveTrackingScreen extends StatefulWidget {
  final String tripId;

  const LiveTrackingScreen({super.key, required this.tripId});

  @override
  State<LiveTrackingScreen> createState() => _LiveTrackingScreenState();
}

class _LiveTrackingScreenState extends State<LiveTrackingScreen> {
  TripAssignment? _trip;
  List<DeliveryStatusLog> _logs = [];
  bool _isLoading = true;
  String? _errorMessage;
  DateTime? _lastRefreshed;

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  Future<void> _loadData() async {
    final auth = Provider.of<AuthService>(context, listen: false);
    if (auth.token == null) return;

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    try {
      final trip = await ApiService.getTripDetail(auth.token!, widget.tripId);
      final logs =
          await ApiService.getTripTrackingLogs(auth.token!, widget.tripId);
      if (mounted) {
        setState(() {
          _trip = trip;
          _logs = logs;
          _lastRefreshed = DateTime.now();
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

  String _formatLastRefreshed() {
    if (_lastRefreshed == null) return '';
    final h = _lastRefreshed!.hour.toString().padLeft(2, '0');
    final m = _lastRefreshed!.minute.toString().padLeft(2, '0');
    final s = _lastRefreshed!.second.toString().padLeft(2, '0');
    return 'Updated $h:$m:$s';
  }

  int _getStatusStepIndex(String status) {
    switch (status) {
      case 'ASSIGNED':
        return 0;
      case 'EN_ROUTE_PICKUP':
        return 1;
      case 'PICKED_UP':
      case 'AT_PICKUP':
        return 2;
      case 'IN_TRANSIT':
        return 3;
      case 'ARRIVED':
      case 'AT_DELIVERY':
        return 4;
      case 'DELIVERED':
      case 'COMPLETED':
        return 5;
      default:
        return 0;
    }
  }

  @override
  Widget build(BuildContext context) {
    final trip = _trip;
    final currentStep = trip != null ? _getStatusStepIndex(trip.status) : 0;
    final progressRatio = (currentStep / 5).clamp(0.0, 1.0);

    return Scaffold(
      backgroundColor: AppColors.backgroundLight,
      appBar: AppBar(
        title: Text(
            'Shipment #${widget.tripId.length > 8 ? widget.tripId.substring(0, 8).toUpperCase() : widget.tripId.toUpperCase()}'),
        backgroundColor: AppColors.cream,
        foregroundColor: AppColors.charcoal,
        actions: [
          if (_lastRefreshed != null)
            Center(
              child: Padding(
                padding: const EdgeInsets.only(right: 4),
                child: Text(
                  _formatLastRefreshed(),
                  style:
                      const TextStyle(fontSize: 11, color: AppColors.textMuted),
                ),
              ),
            ),
          IconButton(
            icon: _isLoading
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(
                        color: AppColors.forest, strokeWidth: 2),
                  )
                : const Icon(Icons.refresh),
            tooltip: 'Refresh Status',
            onPressed: _isLoading ? null : _loadData,
          ),
        ],
      ),
      body: _isLoading
          ? const Center(
              child: CircularProgressIndicator(color: AppColors.primaryGreen))
          : _errorMessage != null
              ? Center(
                  child: AppErrorState(
                    title: 'Unable to Load Tracking Data',
                    message: _errorMessage!,
                    onRetry: _loadData,
                  ),
                )
              : trip == null
                  ? const Center(
                      child: AppEmptyState(
                        title: 'Trip Assignment Not Found',
                        message:
                            'The requested trip record could not be retrieved from the server.',
                        icon: Icons.local_shipping_outlined,
                      ),
                    )
                  : RefreshIndicator(
                      onRefresh: _loadData,
                      color: AppColors.primaryGreen,
                      child: SingleChildScrollView(
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: const EdgeInsets.all(AppDimensions.spacingMd),
                        child: MaxContentWidth(
                          maxWidth: 850,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              // Progress Banner Card
                              _buildProgressBanner(trip, progressRatio),
                              const SizedBox(height: AppDimensions.spacingMd),

                              // Map Corridor Card
                              _buildMapCard(),
                              const SizedBox(height: AppDimensions.spacingMd),

                              // Driver and Vehicle Details
                              _buildDriverVehicleCard(trip),
                              const SizedBox(height: AppDimensions.spacingMd),

                              // Route Logistics Card
                              _buildRouteCard(trip),
                              const SizedBox(height: AppDimensions.spacingLg),

                              // Checkpoint Timeline Log History
                              _buildLogsTimeline(),
                              const SizedBox(height: AppDimensions.spacingXl),
                            ],
                          ),
                        ),
                      ),
                    ),
    );
  }

  Widget _buildProgressBanner(TripAssignment trip, double progressRatio) {
    return Container(
        padding: const EdgeInsets.all(24),
        decoration: BoxDecoration(
            color: AppColors.mint, borderRadius: BorderRadius.circular(26)),
        child: Row(children: [
          Expanded(
              child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                StatusBadge(status: trip.status, size: StatusBadgeSize.small),
                const SizedBox(height: 12),
                Text(trip.cropName ?? 'Agricultural produce',
                    style: const TextStyle(
                        fontSize: 26,
                        fontWeight: FontWeight.w800,
                        letterSpacing: -.8)),
                if (trip.totalWeightKg != null)
                  Text('${trip.totalWeightKg!.toStringAsFixed(0)} kg',
                      style: const TextStyle(fontWeight: FontWeight.w600)),
                const SizedBox(height: 8),
                SelectableText('Trip #${trip.id}',
                    style: const TextStyle(
                        fontSize: 12, color: AppColors.textBody))
              ])),
          const SizedBox(width: 12),
          Column(children: [
            SizedBox.square(
                dimension: 74,
                child: Stack(alignment: Alignment.center, children: [
                  Positioned.fill(
                      child: TweenAnimationBuilder<double>(
                          tween: Tween(begin: 0, end: progressRatio),
                          duration: const Duration(milliseconds: 500),
                          builder: (_, value, child) =>
                              CircularProgressIndicator(
                                  value: value,
                                  strokeWidth: 8,
                                  backgroundColor: Colors.white54,
                                  strokeCap: StrokeCap.round))),
                  Text('${(progressRatio * 100).round()}%',
                      style: const TextStyle(
                          fontWeight: FontWeight.w800, fontSize: 20))
                ])),
            const SizedBox(height: 10),
            const Text('Milestones', style: TextStyle(fontSize: 12))
          ])
        ]));
  }

  Widget _buildMapCard() => ShipmentMap(logs: _logs);

  Widget _buildDriverVehicleCard(TripAssignment trip) {
    return Container(
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      padding: const EdgeInsets.all(AppDimensions.spacingMd),
      child: Row(
        children: [
          Container(
            width: 48,
            height: 48,
            decoration: BoxDecoration(
              color: AppColors.accentSage,
              borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
            ),
            child: const Icon(Icons.person,
                color: AppColors.primaryGreen, size: 26),
          ),
          const SizedBox(width: AppDimensions.spacingMd),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  trip.driverName ?? 'Assigned Logistics Driver',
                  style: const TextStyle(
                      fontWeight: FontWeight.bold,
                      fontSize: 15,
                      color: AppColors.textDark),
                ),
                const SizedBox(height: 2),
                Text(
                  [trip.vehiclePlate, trip.vehicleType]
                      .whereType<String>()
                      .join(' · '),
                  style:
                      const TextStyle(fontSize: 12, color: AppColors.textMuted),
                ),
                if (trip.driverPhone != null) ...[
                  const SizedBox(height: 2),
                  Text(
                    'Phone: ${trip.driverPhone}',
                    style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.primaryGreen,
                        fontWeight: FontWeight.w600),
                  ),
                ],
              ],
            ),
          ),
          if (trip.driverPhone != null)
            IconButton.filledTonal(
              icon: const Icon(Icons.phone,
                  color: AppColors.primaryGreen, size: 20),
              onPressed: () {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Text(
                        'Connecting to driver phone (${trip.driverPhone})...'),
                    backgroundColor: AppColors.primaryGreen,
                  ),
                );
              },
            ),
        ],
      ),
    );
  }

  Widget _buildRouteCard(TripAssignment trip) {
    return Container(
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      padding: const EdgeInsets.all(AppDimensions.spacingLg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const SectionHeader(
              title: 'Logistics Route', subtitle: 'Dispatched transport path'),
          const SizedBox(height: AppDimensions.spacingMd),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Padding(
                padding: EdgeInsets.only(top: 2),
                child: Icon(Icons.trip_origin,
                    color: AppColors.successGreen, size: 18),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Pickup Origin',
                        style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.bold,
                            color: AppColors.textMuted)),
                    const SizedBox(height: 2),
                    Text(
                      trip.origin ?? 'Pickup not supplied',
                      style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: AppColors.textDark),
                    ),
                  ],
                ),
              ),
            ],
          ),
          Padding(
            padding: const EdgeInsets.only(left: 8),
            child: SizedBox(
              height: 28,
              child: VerticalDivider(
                color: AppColors.borderLight,
                thickness: 2,
              ),
            ),
          ),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Padding(
                padding: EdgeInsets.only(top: 2),
                child: Icon(Icons.location_on,
                    color: AppColors.errorRed, size: 18),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Delivery Destination',
                        style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.bold,
                            color: AppColors.textMuted)),
                    const SizedBox(height: 2),
                    Text(
                      trip.destination ?? 'Destination not supplied',
                      style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: AppColors.textDark),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildLogsTimeline() {
    return Container(
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      padding: const EdgeInsets.all(AppDimensions.spacingLg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SectionHeader(
            title: 'Checkpoint History',
            subtitle: 'Audited shipment status updates',
            trailing: Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: AppColors.accentSage,
                borderRadius: BorderRadius.circular(AppDimensions.radiusSm),
              ),
              child: Text(
                '${_logs.length} checkpoints',
                style: const TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: AppColors.primaryGreen),
              ),
            ),
          ),
          const SizedBox(height: AppDimensions.spacingMd),
          if (_logs.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 20),
              child: Center(
                child: Text(
                  'No milestone checkpoints logged yet for this trip.',
                  style: TextStyle(color: AppColors.textMuted, fontSize: 13),
                ),
              ),
            )
          else
            ListView.separated(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: _logs.length,
              separatorBuilder: (_, __) =>
                  const Divider(height: 16, color: AppColors.borderLight),
              itemBuilder: (ctx, idx) {
                // Reverse chronological order
                final log = _logs[_logs.length - 1 - idx];
                final formattedTime = log.timestamp.length >= 16
                    ? log.timestamp.substring(0, 16).replaceFirst('T', ' ')
                    : log.timestamp;

                return Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      margin: const EdgeInsets.only(top: 2),
                      padding: const EdgeInsets.all(6),
                      decoration: BoxDecoration(
                        color: AppColors.accentSage,
                        shape: BoxShape.circle,
                        border: Border.all(
                            color:
                                AppColors.primaryGreen.withValues(alpha: 0.3)),
                      ),
                      child: const Icon(Icons.check_circle_outline,
                          size: 14, color: AppColors.primaryGreen),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              StatusBadge(
                                status: log.status,
                                size: StatusBadgeSize.small,
                              ),
                              Text(
                                formattedTime,
                                style: const TextStyle(
                                    fontSize: 11, color: AppColors.textMuted),
                              ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          Row(
                            children: [
                              const Icon(Icons.place_outlined,
                                  size: 14, color: AppColors.textMuted),
                              const SizedBox(width: 4),
                              Expanded(
                                child: Text(
                                  log.location,
                                  style: const TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w600,
                                      color: AppColors.textDark),
                                ),
                              ),
                            ],
                          ),
                          if (log.notes != null && log.notes!.isNotEmpty) ...[
                            const SizedBox(height: 3),
                            Text(
                              log.notes!,
                              style: const TextStyle(
                                  fontSize: 12,
                                  color: AppColors.textMuted,
                                  fontStyle: FontStyle.italic),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                );
              },
            ),
        ],
      ),
    );
  }
}
