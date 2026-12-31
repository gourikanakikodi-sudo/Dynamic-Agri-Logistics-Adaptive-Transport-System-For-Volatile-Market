import 'package:flutter/material.dart';
import '../widgets/shipment_map.dart';
import 'package:provider/provider.dart';
import '../models/trip.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';
import '../widgets/status_badge.dart';
import '../widgets/section_header.dart';
import '../widgets/responsive_layout.dart';

class TripDetailScreen extends StatefulWidget {
  final TripAssignment trip;

  const TripDetailScreen({super.key, required this.trip});

  @override
  State<TripDetailScreen> createState() => _TripDetailScreenState();
}

class _TripDetailScreenState extends State<TripDetailScreen> {
  late TripAssignment _currentTrip;
  List<DeliveryStatusLog> _logs = [];
  bool _isLoading = false;

  // Backend-supported status sequence (matches TripStatus enum order)
  final List<String> _statusSequence = [
    'ASSIGNED',
    'EN_ROUTE_PICKUP',
    'AT_PICKUP',
    'PICKED_UP',
    'IN_TRANSIT',
    'ARRIVED',
    'AT_DELIVERY',
    'DELIVERED',
    'COMPLETED',
  ];

  @override
  void initState() {
    super.initState();
    _currentTrip = widget.trip;
    _logs = widget.trip.deliveryStatusLogs;
    _refreshTripDetails();
  }

  Future<void> _refreshTripDetails() async {
    final auth = Provider.of<AuthService>(context, listen: false);
    if (auth.token == null) return;

    setState(() => _isLoading = true);
    try {
      final updated =
          await ApiService.getTripDetail(auth.token!, _currentTrip.id);
      if (mounted) {
        setState(() {
          _currentTrip = updated;
          _logs = updated.deliveryStatusLogs;
        });
      }
    } catch (_) {
      // Keep existing data on refresh error
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  String _getNextStatus(String currentStatus) {
    final idx = _statusSequence.indexOf(currentStatus);
    if (idx >= 0 && idx < _statusSequence.length - 1) {
      return _statusSequence[idx + 1];
    }
    return currentStatus;
  }

  bool get _canAdvance {
    final status = _currentTrip.status;
    return status != 'COMPLETED' &&
        status != 'DELIVERED' &&
        status != 'CANCELLED' &&
        _getNextStatus(status) != status;
  }

  String _getStatusActionLabel(String nextStatus) {
    switch (nextStatus) {
      case 'EN_ROUTE_PICKUP':
        return 'Start Trip — Head to Pickup';
      case 'AT_PICKUP':
        return 'Arrived at Pickup Location';
      case 'PICKED_UP':
        return 'Confirm Cargo Loaded';
      case 'IN_TRANSIT':
        return 'Depart — Start Transit';
      case 'ARRIVED':
        return 'Arrived at Delivery Point';
      case 'AT_DELIVERY':
        return 'Ready to Hand Over Cargo';
      case 'DELIVERED':
        return 'Confirm Cargo Delivered';
      case 'COMPLETED':
        return 'Finalise & Close Trip';
      default:
        return 'Advance to "${nextStatus.replaceAll("_", " ")}"';
    }
  }

  int _getStepIndex(String status) {
    // Simplified 7-step visual stepper (some statuses share a step)
    switch (status) {
      case 'ASSIGNED':
        return 0;
      case 'EN_ROUTE_PICKUP':
        return 1;
      case 'AT_PICKUP':
      case 'PICKED_UP':
        return 2;
      case 'IN_TRANSIT':
        return 3;
      case 'ARRIVED':
      case 'AT_DELIVERY':
        return 4;
      case 'DELIVERED':
        return 5;
      case 'COMPLETED':
        return 6;
      default:
        return 0;
    }
  }

  Future<void> _showStatusUpdateDialog(String targetStatus) async {
    final delivery = targetStatus == 'DELIVERED';
    final form = GlobalKey<FormState>();
    final proof = TextEditingController();
    final quantity = TextEditingController();
    final defaultLocation = _defaultLocationFor(targetStatus);
    final locationController = TextEditingController(text: defaultLocation);
    final notesController = TextEditingController();

    final confirmed = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppDimensions.radiusLg)),
        title: const Row(
          children: [
            Icon(Icons.local_shipping_rounded, color: AppColors.primaryGreen),
            SizedBox(width: 8),
            Expanded(
              child: Text(
                'Confirm Status Update',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 17),
              ),
            ),
          ],
        ),
        content: SingleChildScrollView(
          child: Form(
              key: form,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: AppColors.accentSage,
                      borderRadius:
                          BorderRadius.circular(AppDimensions.radiusMd),
                    ),
                    child: Row(
                      children: [
                        const Icon(Icons.arrow_forward_rounded,
                            size: 16, color: AppColors.primaryGreen),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'New status: ${targetStatus.replaceAll("_", " ")}',
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.bold,
                              color: AppColors.primaryGreen,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 6),
                  const Text(
                    'This will be permanently recorded in the delivery tracking log.',
                    style: TextStyle(fontSize: 12, color: AppColors.textMuted),
                  ),
                  const SizedBox(height: 14),
                  TextFormField(
                    controller: locationController,
                    decoration: const InputDecoration(
                      labelText: 'Current Location / Checkpoint *',
                      prefixIcon: Icon(Icons.pin_drop_rounded,
                          color: AppColors.primaryGreen),
                    ),
                  ),
                  const SizedBox(height: 12),
                  if (delivery) ...[
                    TextFormField(
                        controller: quantity,
                        keyboardType: const TextInputType.numberWithOptions(
                            decimal: true),
                        decoration: const InputDecoration(
                            labelText: 'Delivered quantity (kg) *'),
                        validator: (text) {
                          final kg = double.tryParse(text ?? '');
                          return kg != null && kg.isFinite && kg > 0
                              ? null
                              : 'Enter a positive weight';
                        }),
                    TextFormField(
                        controller: proof,
                        decoration: const InputDecoration(
                            labelText: 'Proof of delivery URL *'),
                        keyboardType: TextInputType.url,
                        validator: (text) {
                          final uri = Uri.tryParse(text?.trim() ?? '');
                          return uri != null &&
                                  uri.host.isNotEmpty &&
                                  ['https', 'http'].contains(uri.scheme)
                              ? null
                              : 'Enter a link to the signed receipt or photo';
                        }),
                  ],
                  TextFormField(
                    controller: notesController,
                    decoration: const InputDecoration(
                      labelText: 'Driver Notes (optional)',
                      hintText: 'e.g. Cargo sealed, loaded 50 bags',
                      prefixIcon:
                          Icon(Icons.notes_rounded, color: AppColors.textMuted),
                    ),
                    maxLines: 2,
                  ),
                ],
              )),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () {
              if (form.currentState!.validate()) Navigator.pop(ctx, true);
            },
            style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.primaryGreen),
            child: const Text('Confirm Update'),
          ),
        ],
      ),
    );

    if (confirmed != true || !mounted) return;

    final auth = Provider.of<AuthService>(context, listen: false);
    if (auth.token == null) return;

    setState(() => _isLoading = true);
    try {
      final updated = await ApiService.updateTripStatus(
        auth.token!,
        _currentTrip.id,
        targetStatus,
        locationName: locationController.text.trim(),
        deliveredQuantityKg: delivery ? double.parse(quantity.text) : null,
        proofUrl: delivery ? proof.text.trim() : null,
        notes: notesController.text.trim().isNotEmpty
            ? notesController.text.trim()
            : 'Driver updated status to ${targetStatus.replaceAll("_", " ")}',
      );

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content:
                Text('Status updated to ${targetStatus.replaceAll("_", " ")}'),
            backgroundColor: AppColors.successGreen,
            behavior: SnackBarBehavior.floating,
          ),
        );
        setState(() {
          _currentTrip = updated;
          _logs = updated.deliveryStatusLogs;
        });
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
                'Failed to update status: ${e.toString().replaceAll("Exception: ", "")}'),
            backgroundColor: AppColors.errorRed,
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  String _defaultLocationFor(String status) {
    switch (status) {
      case 'EN_ROUTE_PICKUP':
        return 'En Route to ${_currentTrip.origin ?? "Farm Pickup"}';
      case 'AT_PICKUP':
        return _currentTrip.origin ?? 'Farm Pickup Point';
      case 'PICKED_UP':
        return '${_currentTrip.origin ?? "Farm"} — Cargo Loaded';
      case 'IN_TRANSIT':
        return 'Highway — Departed from ${_currentTrip.origin ?? "Origin"}';
      case 'ARRIVED':
        return _currentTrip.destination ?? 'Delivery Terminal';
      case 'AT_DELIVERY':
        return '${_currentTrip.destination ?? "Delivery Hub"} — Ready to Hand Over';
      case 'DELIVERED':
        return _currentTrip.destination ?? 'Delivery Terminal';
      case 'COMPLETED':
        return '${_currentTrip.destination ?? "Destination"} — Trip Closed';
      default:
        return '';
    }
  }

  Future<void> _showAddCheckpointDialog() async {
    final latitude = TextEditingController();
    final longitude = TextEditingController();
    String kind = 'Checkpoint';
    final locationController = TextEditingController();
    final notesController = TextEditingController();

    await showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(AppDimensions.radiusLg)),
        title: const Row(
          children: [
            Icon(Icons.add_location_alt_rounded, color: AppColors.infoBlue),
            SizedBox(width: 8),
            Text('Log Checkpoint',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 17)),
          ],
        ),
        content: SingleChildScrollView(
            child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Record a transit checkpoint for shipment tracking.',
              style: TextStyle(fontSize: 13, color: AppColors.textMuted),
            ),
            const SizedBox(height: 14),
            TextFormField(
              controller: locationController,
              decoration: const InputDecoration(
                labelText: 'Checkpoint Location *',
                hintText: 'e.g. Toll Plaza NH-48, Davanagere',
                prefixIcon:
                    Icon(Icons.pin_drop_rounded, color: AppColors.primaryGreen),
              ),
            ),
            DropdownButtonFormField<String>(
                initialValue: kind,
                items: [
                  for (final value in ['Checkpoint', 'Breakdown', 'Delay'])
                    DropdownMenuItem(value: value, child: Text(value))
                ],
                onChanged: (v) => kind = v!),
            TextField(
                controller: latitude,
                decoration:
                    const InputDecoration(labelText: 'Latitude (optional)')),
            TextField(
                controller: longitude,
                decoration:
                    const InputDecoration(labelText: 'Longitude (optional)')),
            const SizedBox(height: 12),
            TextFormField(
              controller: notesController,
              decoration: const InputDecoration(
                labelText: 'Remarks (optional)',
                hintText: 'e.g. Traffic delay, fuel stop',
                prefixIcon:
                    Icon(Icons.notes_rounded, color: AppColors.textMuted),
              ),
              maxLines: 2,
            ),
          ],
        )),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () async {
              final location = locationController.text.trim();
              final lat = double.tryParse(latitude.text);
              final lng = double.tryParse(longitude.text);
              if (location.isEmpty ||
                  ((latitude.text.isNotEmpty || longitude.text.isNotEmpty) &&
                      (lat == null ||
                          lng == null ||
                          !(lat.abs() <= 90 && lng.abs() <= 180)))) {
                ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
                    content: Text(
                        'Enter a location and a valid coordinate pair or leave both coordinates blank.')));
                return;
              }
              Navigator.pop(ctx);

              final auth = Provider.of<AuthService>(context, listen: false);
              if (auth.token == null) return;

              try {
                await ApiService.sendTrackingLog(
                  auth.token!,
                  _currentTrip.id,
                  latitude: lat,
                  longitude: lng,
                  incident: kind != 'Checkpoint',
                  locationName: location,
                  notes: '$kind. ${notesController.text.trim()}',
                );
                if (mounted) {
                  _refreshTripDetails();
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text('Checkpoint logged successfully'),
                      backgroundColor: AppColors.successGreen,
                      behavior: SnackBarBehavior.floating,
                    ),
                  );
                }
              } catch (e) {
                if (mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text(
                          'Failed to log checkpoint: ${e.toString().replaceAll("Exception: ", "")}'),
                      backgroundColor: AppColors.errorRed,
                    ),
                  );
                }
              }
            },
            style: ElevatedButton.styleFrom(
                backgroundColor: AppColors.primaryGreen),
            child: const Text('Save Checkpoint'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final nextStatus = _getNextStatus(_currentTrip.status);
    final currentStep = _getStepIndex(_currentTrip.status);
    final shortId = _currentTrip.id.length > 8
        ? _currentTrip.id.substring(0, 8).toUpperCase()
        : _currentTrip.id.toUpperCase();

    return Scaffold(
      backgroundColor: AppColors.backgroundLight,
      appBar: AppBar(
        title: Text('Trip #$shortId'),
        backgroundColor: AppColors.cream,
        foregroundColor: AppColors.charcoal,
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh_rounded),
            tooltip: 'Refresh',
            onPressed: _refreshTripDetails,
          ),
        ],
      ),
      // Primary action as a floating bottom bar — easy to reach while driving
      bottomNavigationBar: _canAdvance
          ? Container(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
              decoration: BoxDecoration(
                color: AppColors.surfaceWhite,
                border:
                    const Border(top: BorderSide(color: AppColors.borderLight)),
                boxShadow: AppShadows.elevatedShadow,
              ),
              child: SafeArea(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton.icon(
                        onPressed: _isLoading
                            ? null
                            : () => _showStatusUpdateDialog(nextStatus),
                        icon: _isLoading
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: Colors.white,
                                ),
                              )
                            : const Icon(Icons.arrow_circle_right_rounded,
                                size: 20),
                        label: Text(
                          _getStatusActionLabel(nextStatus),
                          style: const TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 15,
                          ),
                        ),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppColors.primaryGreen,
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(
                            borderRadius:
                                BorderRadius.circular(AppDimensions.radiusMd),
                          ),
                        ),
                      ),
                    ),
                    if (_currentTrip.status == 'IN_TRANSIT' ||
                        _currentTrip.status == 'EN_ROUTE_PICKUP') ...[
                      const SizedBox(height: 8),
                      SizedBox(
                        width: double.infinity,
                        child: OutlinedButton.icon(
                          onPressed: _showAddCheckpointDialog,
                          icon: const Icon(Icons.add_location_alt_rounded,
                              size: 16),
                          label: const Text('Log Checkpoint'),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: AppColors.primaryGreen,
                            side:
                                const BorderSide(color: AppColors.primaryGreen),
                            padding: const EdgeInsets.symmetric(vertical: 10),
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            )
          : null,
      body: _isLoading && _logs.isEmpty
          ? const Center(
              child: CircularProgressIndicator(color: AppColors.primaryGreen),
            )
          : SingleChildScrollView(
              padding: EdgeInsets.only(
                left: AppDimensions.spacingMd,
                right: AppDimensions.spacingMd,
                top: AppDimensions.spacingMd,
                bottom: _canAdvance
                    ? AppDimensions.spacingMd
                    : AppDimensions.spacingXl,
              ),
              child: MaxContentWidth(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // 1. Trip header + timeline stepper
                    _buildTimelineCard(currentStep),
                    const SizedBox(height: AppDimensions.spacingMd),

                    // 2. Cargo + pickup/delivery info
                    _buildCargoAndRouteCard(),
                    const SizedBox(height: AppDimensions.spacingMd),

                    // 3. Farmer / booking contact info
                    _buildContactInfoCard(),
                    const SizedBox(height: AppDimensions.spacingMd),

                    // 4. Vehicle info
                    _buildVehicleCard(),
                    const SizedBox(height: AppDimensions.spacingMd),

                    // 5. Route map (static visualisation – labelled as such)
                    _buildRouteMapCard(),
                    const SizedBox(height: AppDimensions.spacingMd),

                    // 6. Audit log timeline
                    _buildAuditLogsCard(),
                    const SizedBox(height: AppDimensions.spacingXl),
                  ],
                ),
              ),
            ),
    );
  }

  // ──────────────────────────────────────────────
  // Timeline header card
  // ──────────────────────────────────────────────

  Widget _buildTimelineCard(int currentStep) {
    return Container(
      padding: const EdgeInsets.all(AppDimensions.spacingMd),
      decoration: BoxDecoration(
        color: AppColors.lavender,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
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
                      _currentTrip.cropName ?? 'Agricultural Freight',
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 23,
                        color: AppColors.textDark,
                      ),
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '₹${_currentTrip.price.toStringAsFixed(0)} • ${(_currentTrip.totalWeightKg ?? 0).toStringAsFixed(0)} kg',
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: AppColors.primaryGreen,
                      ),
                    ),
                  ],
                ),
              ),
              StatusBadge(
                  status: _currentTrip.status,
                  customLabel: _currentTrip.status),
            ],
          ),
          const Divider(height: 24),

          // Horizontal stepper
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                _stepDot(0, 'Assigned', currentStep),
                _stepLine(0, currentStep),
                _stepDot(1, 'En Route', currentStep),
                _stepLine(1, currentStep),
                _stepDot(2, 'Pickup', currentStep),
                _stepLine(2, currentStep),
                _stepDot(3, 'Transit', currentStep),
                _stepLine(3, currentStep),
                _stepDot(4, 'Arrived', currentStep),
                _stepLine(4, currentStep),
                _stepDot(5, 'Delivered', currentStep),
                _stepLine(5, currentStep),
                _stepDot(6, 'Closed', currentStep),
              ],
            ),
          ),

          // Status timestamps
          if (_currentTrip.startedAt != null ||
              _currentTrip.completedAt != null) ...[
            const SizedBox(height: 12),
            Wrap(
              runSpacing: 8,
              children: [
                if (_currentTrip.startedAt != null)
                  _buildTimestampChip(
                    Icons.play_arrow_rounded,
                    'Started',
                    _formatTimestamp(_currentTrip.startedAt!),
                    AppColors.infoBlue,
                  ),
                if (_currentTrip.startedAt != null &&
                    _currentTrip.completedAt != null)
                  const SizedBox(width: 8),
                if (_currentTrip.completedAt != null)
                  _buildTimestampChip(
                    Icons.check_circle_rounded,
                    'Completed',
                    _formatTimestamp(_currentTrip.completedAt!),
                    AppColors.successGreen,
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildTimestampChip(
      IconData icon, String label, String value, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(AppDimensions.radiusPill),
        border: Border.all(color: color.withValues(alpha: 0.3)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 12, color: color),
          const SizedBox(width: 4),
          Text(
            '$label: $value',
            style: TextStyle(
                fontSize: 11, fontWeight: FontWeight.w600, color: color),
          ),
        ],
      ),
    );
  }

  Widget _stepDot(int index, String label, int currentStep) {
    final isDone = index < currentStep;
    final isCurrent = index == currentStep;

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        CircleAvatar(
          radius: 13,
          backgroundColor: isCurrent
              ? AppColors.primaryGreen
              : isDone
                  ? AppColors.successGreen
                  : AppColors.borderLight,
          child: Icon(
            isDone
                ? Icons.check_rounded
                : isCurrent
                    ? Icons.play_arrow_rounded
                    : Icons.circle,
            size: 13,
            color: isDone || isCurrent ? Colors.white : AppColors.textMuted,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          label,
          style: TextStyle(
            fontSize: 10,
            fontWeight: isCurrent ? FontWeight.bold : FontWeight.w500,
            color: isCurrent
                ? AppColors.primaryGreen
                : isDone
                    ? AppColors.textDark
                    : AppColors.textMuted,
          ),
        ),
      ],
    );
  }

  Widget _stepLine(int index, int currentStep) {
    return Container(
      width: 24,
      height: 2,
      margin: const EdgeInsets.symmetric(horizontal: 2, vertical: 12),
      color:
          index < currentStep ? AppColors.successGreen : AppColors.borderLight,
    );
  }

  // ──────────────────────────────────────────────
  // Cargo & Route card
  // ──────────────────────────────────────────────

  Widget _buildCargoAndRouteCard() {
    return Container(
      padding: const EdgeInsets.all(AppDimensions.spacingMd),
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const SectionHeader(
            title: 'Cargo & Route',
            subtitle: 'Freight specifications',
            icon: Icons.inventory_2_outlined,
          ),
          const SizedBox(height: AppDimensions.spacingSm),
          _infoRow(Icons.eco_rounded, AppColors.successGreen, 'Crop Type',
              _currentTrip.cropName ?? '—'),
          _infoRow(
            Icons.scale_rounded,
            AppColors.infoBlue,
            'Cargo Weight',
            '${(_currentTrip.totalWeightKg ?? 0).toStringAsFixed(0)} kg  (${((_currentTrip.totalWeightKg ?? 0) / 100).toStringAsFixed(1)} qtl)',
          ),
          const Divider(height: 20),
          // Origin
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Padding(
                padding: EdgeInsets.only(top: 2),
                child: Icon(Icons.trip_origin,
                    size: 18, color: AppColors.successGreen),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Pickup Origin',
                      style: TextStyle(
                          fontSize: 11,
                          color: AppColors.textMuted,
                          fontWeight: FontWeight.bold),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      _currentTrip.origin ?? '—',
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
              height: 20,
              child:
                  VerticalDivider(color: AppColors.borderLight, thickness: 2),
            ),
          ),
          // Destination
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Padding(
                padding: EdgeInsets.only(top: 2),
                child: Icon(Icons.location_on,
                    size: 18, color: AppColors.errorRed),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Delivery Destination',
                      style: TextStyle(
                          fontSize: 11,
                          color: AppColors.textMuted,
                          fontWeight: FontWeight.bold),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      _currentTrip.destination ?? '—',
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

  // ──────────────────────────────────────────────
  // Contact info card (farmer / booking)
  // ──────────────────────────────────────────────

  Widget _buildContactInfoCard() {
    // Driver info is available; farmer/requester detail comes through booking
    final hasDriverInfo =
        _currentTrip.driverName != null || _currentTrip.driverPhone != null;

    if (!hasDriverInfo) return const SizedBox.shrink();

    return Container(
      padding: const EdgeInsets.all(AppDimensions.spacingMd),
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const SectionHeader(
            title: 'Driver Information',
            icon: Icons.person_outline_rounded,
          ),
          const SizedBox(height: AppDimensions.spacingSm),
          Row(
            children: [
              Container(
                width: 46,
                height: 46,
                decoration: BoxDecoration(
                  color: AppColors.accentSage,
                  borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
                ),
                child: const Icon(Icons.person,
                    color: AppColors.primaryGreen, size: 24),
              ),
              const SizedBox(width: AppDimensions.spacingMd),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      _currentTrip.driverName ?? 'Assigned Driver',
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 15,
                        color: AppColors.textDark,
                      ),
                    ),
                    if (_currentTrip.driverPhone != null &&
                        _currentTrip.driverPhone!.isNotEmpty) ...[
                      const SizedBox(height: 2),
                      Row(
                        children: [
                          const Icon(Icons.phone_outlined,
                              size: 14, color: AppColors.textMuted),
                          const SizedBox(width: 4),
                          Text(
                            _currentTrip.driverPhone!,
                            style: const TextStyle(
                              fontSize: 13,
                              color: AppColors.primaryGreen,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  // ──────────────────────────────────────────────
  // Vehicle info card
  // ──────────────────────────────────────────────

  Widget _buildVehicleCard() {
    return Container(
      padding: const EdgeInsets.all(AppDimensions.spacingMd),
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const SectionHeader(
            title: 'Vehicle Information',
            icon: Icons.local_shipping_outlined,
          ),
          const SizedBox(height: AppDimensions.spacingSm),
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: AppColors.infoLight,
                  borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
                ),
                child: const Icon(Icons.local_shipping_rounded,
                    color: AppColors.infoBlue, size: 28),
              ),
              const SizedBox(width: AppDimensions.spacingMd),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      _currentTrip.vehiclePlate ?? '—',
                      style: const TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 18,
                        color: AppColors.textDark,
                        letterSpacing: 0.5,
                      ),
                    ),
                    if (_currentTrip.vehicleType != null &&
                        _currentTrip.vehicleType!.isNotEmpty) ...[
                      const SizedBox(height: 2),
                      Text(
                        _currentTrip.vehicleType!,
                        style: const TextStyle(
                            fontSize: 13, color: AppColors.textMuted),
                      ),
                    ],
                  ],
                ),
              ),
              // Compensation tag
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: AppColors.accentSage,
                  borderRadius: BorderRadius.circular(AppDimensions.radiusMd),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    const Text('Fare',
                        style: TextStyle(
                            fontSize: 10, color: AppColors.textMuted)),
                    Text(
                      '₹${_currentTrip.price.toStringAsFixed(0)}',
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.bold,
                        color: AppColors.primaryGreen,
                      ),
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

  // ──────────────────────────────────────────────
  // Static route map card
  // ──────────────────────────────────────────────

  Widget _buildRouteMapCard() => ShipmentMap(logs: _logs);
  Widget _buildAuditLogsCard() {
    return Container(
      padding: const EdgeInsets.all(AppDimensions.spacingMd),
      decoration: BoxDecoration(
        color: AppColors.surfaceWhite,
        borderRadius: BorderRadius.circular(AppDimensions.radiusLg),
        border: Border.all(color: AppColors.borderLight),
        boxShadow: AppShadows.cardShadow,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SectionHeader(
            title: 'Tracking History',
            subtitle: 'Audited milestone log',
            icon: Icons.history_rounded,
            trailing: Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: AppColors.accentSage,
                borderRadius: BorderRadius.circular(AppDimensions.radiusPill),
              ),
              child: Text(
                '${_logs.length} logged',
                style: const TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.bold,
                  color: AppColors.primaryGreen,
                ),
              ),
            ),
          ),
          const SizedBox(height: AppDimensions.spacingSm),
          if (_logs.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 16),
              child: Center(
                child: Text(
                  'No tracking logs yet. Milestones will appear as you progress.',
                  style: TextStyle(fontSize: 12, color: AppColors.textMuted),
                  textAlign: TextAlign.center,
                ),
              ),
            )
          else
            ListView.separated(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: _logs.length,
              separatorBuilder: (_, __) => const Divider(height: 16),
              itemBuilder: (ctx, idx) {
                final log =
                    _logs[_logs.length - 1 - idx]; // reverse chronological
                final timeStr = _formatTimestamp(log.timestamp);
                return Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    CircleAvatar(
                      radius: 14,
                      backgroundColor:
                          AppColors.primaryGreen.withValues(alpha: 0.1),
                      child: const Icon(
                        Icons.check_circle_outline_rounded,
                        size: 16,
                        color: AppColors.primaryGreen,
                      ),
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
                                  size: StatusBadgeSize.small),
                              Text(
                                timeStr,
                                style: const TextStyle(
                                    fontSize: 11, color: AppColors.textMuted),
                              ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text(
                            log.location,
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                              color: AppColors.textDark,
                            ),
                          ),
                          if (log.notes != null && log.notes!.isNotEmpty) ...[
                            const SizedBox(height: 2),
                            Text(
                              log.notes!,
                              style: const TextStyle(
                                fontSize: 12,
                                color: AppColors.textMuted,
                                fontStyle: FontStyle.italic,
                              ),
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

  // ──────────────────────────────────────────────
  // Helpers
  // ──────────────────────────────────────────────

  Widget _infoRow(IconData icon, Color iconColor, String label, String value) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 17, color: iconColor),
          const SizedBox(width: 10),
          SizedBox(
            width: 130,
            child: Text(
              label,
              style: const TextStyle(fontSize: 12, color: AppColors.textMuted),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: AppColors.textDark,
              ),
            ),
          ),
        ],
      ),
    );
  }

  String _formatTimestamp(String iso) {
    if (iso.length >= 16) {
      return iso.substring(0, 16).replaceFirst('T', '  ');
    }
    return iso;
  }
}
