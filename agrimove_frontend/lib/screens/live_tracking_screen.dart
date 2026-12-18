import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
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

  // Static corridor waypoints for route visualisation (no live GPS available).
  // Real-time positioning requires a geolocator integration not yet implemented.
  final LatLng _pickupCoord = const LatLng(16.4000, 74.7500);
  final LatLng _destCoord = const LatLng(12.9716, 77.5946);
  final LatLng _driverCoord = const LatLng(14.4644, 75.9218);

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
      final logs = await ApiService.getTripTrackingLogs(auth.token!, widget.tripId);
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
        title: Text('Shipment #${widget.tripId.length > 8 ? widget.tripId.substring(0, 8).toUpperCase() : widget.tripId.toUpperCase()}'),
        backgroundColor: AppColors.primaryGreen,
        foregroundColor: Colors.white,
        actions: [
          if (_lastRefreshed != null)
            Center(
              child: Padding(
                padding: const EdgeInsets.only(right: 4),
                child: Text(
                  _formatLastRefreshed(),
                  style: const TextStyle(fontSize: 11, color: Colors.white70),
                ),
              ),
            ),
          IconButton(
            icon: _isLoading
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                  )
                : const Icon(Icons.refresh),
            tooltip: 'Refresh Status',
            onPressed: _isLoading ? null : _loadData,
          ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: AppColors.primaryGreen))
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
                        message: 'The requested trip record could not be retrieved from the server.',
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
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      trip.cropName ?? 'Agricultural Produce',
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.bold,
                        fontSize: 20,
                        letterSpacing: -0.3,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Trip #${trip.id}',
                      style: TextStyle(
                        color: Colors.white.withValues(alpha: 0.8),
                        fontSize: 12,
                        fontFamily: 'monospace',
                      ),
                    ),
                  ],
                ),
              ),
              StatusBadge(
                status: trip.status,
                size: StatusBadgeSize.regular,
              ),
            ],
          ),
          const SizedBox(height: AppDimensions.spacingMd),

          ClipRRect(
            borderRadius: BorderRadius.circular(AppDimensions.radiusPill),
            child: LinearProgressIndicator(
              value: progressRatio,
              minHeight: 8,
              backgroundColor: Colors.white24,
              valueColor: const AlwaysStoppedAnimation<Color>(AppColors.warningAmber),
            ),
          ),
          const SizedBox(height: AppDimensions.spacingSm),

          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                '${(progressRatio * 100).toInt()}% Route Completed',
                style: const TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.w600,
                  fontSize: 12,
                ),
              ),
              Text(
                'Cargo: ${(trip.totalWeightKg ?? 5000).toStringAsFixed(0)} kg',
                style: const TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.bold,
                  fontSize: 12,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildMapCard() {
    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            height: 240,
            child: Stack(
              children: [
                FlutterMap(
                  options: MapOptions(
                    initialCenter: _driverCoord,
                    initialZoom: 6.8,
                  ),
                  children: [
                    TileLayer(
                      urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                      userAgentPackageName: 'com.dynamicagrilogistics.farmer_logistics_mobile',
                    ),
                    PolylineLayer(
                      polylines: [
                        Polyline(
                          points: [_pickupCoord, _driverCoord, _destCoord],
                          strokeWidth: 4.0,
                          color: AppColors.primaryGreen,
                        ),
                      ],
                    ),
                    MarkerLayer(
                      markers: [
                        Marker(
                          point: _pickupCoord,
                          width: 36,
                          height: 36,
                          child: const Icon(Icons.location_on, color: AppColors.successGreen, size: 36),
                        ),
                        Marker(
                          point: _driverCoord,
                          width: 40,
                          height: 40,
                          child: Container(
                            decoration: BoxDecoration(
                              color: AppColors.primaryGreen,
                              shape: BoxShape.circle,
                              border: Border.all(color: Colors.white, width: 2.5),
                              boxShadow: AppShadows.cardShadow,
                            ),
                            child: const Icon(Icons.local_shipping, color: Colors.white, size: 20),
                          ),
                        ),
                        Marker(
                          point: _destCoord,
                          width: 36,
                          height: 36,
                          child: const Icon(Icons.flag_rounded, color: AppColors.errorRed, size: 36),
                        ),
                      ],
                    ),
                  ],
                ),
                Positioned(
                  top: 10,
                  left: 10,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                    decoration: BoxDecoration(
                      color: Colors.black.withValues(alpha: 0.72),
                      borderRadius: BorderRadius.circular(AppDimensions.radiusSm),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.info_outline, color: Colors.white, size: 12),
                        SizedBox(width: 5),
                        Text(
                          'Static Route View — No Live GPS',
                          style: TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w500),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppDimensions.spacingMd, vertical: 10),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceAround,
              children: [
                _buildMapLegend(Icons.location_on, AppColors.successGreen, 'Origin Point'),
                _buildMapLegend(Icons.local_shipping, AppColors.primaryGreen, 'In Transit'),
                _buildMapLegend(Icons.flag_rounded, AppColors.errorRed, 'Destination'),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildMapLegend(IconData icon, Color color, String label) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, color: color, size: 14),
        const SizedBox(width: 4),
        Text(
          label,
          style: const TextStyle(fontSize: 11, color: AppColors.textMuted, fontWeight: FontWeight.w500),
        ),
      ],
    );
  }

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
            child: const Icon(Icons.person, color: AppColors.primaryGreen, size: 26),
          ),
          const SizedBox(width: AppDimensions.spacingMd),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  trip.driverName ?? 'Assigned Logistics Driver',
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15, color: AppColors.textDark),
                ),
                const SizedBox(height: 2),
                Text(
                  'Vehicle: ${trip.vehiclePlate ?? "KA 22 F 1234"} • ${trip.vehicleType ?? "10-Ton Truck"}',
                  style: const TextStyle(fontSize: 12, color: AppColors.textMuted),
                ),
                if (trip.driverPhone != null) ...[
                  const SizedBox(height: 2),
                  Text(
                    'Phone: ${trip.driverPhone}',
                    style: const TextStyle(fontSize: 12, color: AppColors.primaryGreen, fontWeight: FontWeight.w600),
                  ),
                ],
              ],
            ),
          ),
          if (trip.driverPhone != null)
            IconButton.filledTonal(
              icon: const Icon(Icons.phone, color: AppColors.primaryGreen, size: 20),
              onPressed: () {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Text('Connecting to driver phone (${trip.driverPhone})...'),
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
          const SectionHeader(title: 'Logistics Route', subtitle: 'Dispatched transport path'),
          const SizedBox(height: AppDimensions.spacingMd),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Padding(
                padding: EdgeInsets.only(top: 2),
                child: Icon(Icons.trip_origin, color: AppColors.successGreen, size: 18),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Pickup Origin', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: AppColors.textMuted)),
                    const SizedBox(height: 2),
                    Text(
                      trip.origin ?? 'Farm Gate, Belagavi District, Karnataka',
                      style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppColors.textDark),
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
                child: Icon(Icons.location_on, color: AppColors.errorRed, size: 18),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Delivery Destination', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: AppColors.textMuted)),
                    const SizedBox(height: 2),
                    Text(
                      trip.destination ?? 'Bengaluru Central APMC Market',
                      style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppColors.textDark),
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
                style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: AppColors.primaryGreen),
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
              separatorBuilder: (_, __) => const Divider(height: 16, color: AppColors.borderLight),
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
                        border: Border.all(color: AppColors.primaryGreen.withValues(alpha: 0.3)),
                      ),
                      child: const Icon(Icons.check_circle_outline, size: 14, color: AppColors.primaryGreen),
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
                                style: const TextStyle(fontSize: 11, color: AppColors.textMuted),
                              ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          Row(
                            children: [
                              const Icon(Icons.place_outlined, size: 14, color: AppColors.textMuted),
                              const SizedBox(width: 4),
                              Expanded(
                                child: Text(
                                  log.location,
                                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: AppColors.textDark),
                                ),
                              ),
                            ],
                          ),
                          if (log.notes != null && log.notes!.isNotEmpty) ...[
                            const SizedBox(height: 3),
                            Text(
                              log.notes!,
                              style: const TextStyle(fontSize: 12, color: AppColors.textMuted, fontStyle: FontStyle.italic),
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
