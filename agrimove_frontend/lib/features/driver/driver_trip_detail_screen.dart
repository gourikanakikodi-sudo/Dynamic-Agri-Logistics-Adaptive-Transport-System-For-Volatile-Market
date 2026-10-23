import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import '../../core/theme.dart';
import '../../models/trip.dart';
import '../../services/driver_service.dart';
import '../../services/driver_location_tracking_service.dart';
import '../../services/tracking_service.dart';
import '../../services/trip_service.dart';
import '../../shared/empty_state.dart';
import '../../shared/status_badge.dart';

/// Allowed forward transitions a Driver can trigger.
/// Backend enforces the same matrix; this just controls which button shows.
const Map<String, String> _nextStatus = {
  'ASSIGNED': 'ACCEPTED',
  'ACCEPTED': 'IN_PROGRESS',
  'IN_PROGRESS': 'DELIVERED',
};

const Map<String, String> _actionLabel = {
  'ACCEPTED': 'Accept Trip',
  'IN_PROGRESS': 'Start Trip',
  'DELIVERED': 'Mark as Delivered',
};

class DriverTripDetailScreen extends StatefulWidget {
  final String tripId;
  const DriverTripDetailScreen({super.key, required this.tripId});

  @override
  State<DriverTripDetailScreen> createState() => _DriverTripDetailScreenState();
}

class _DriverTripDetailScreenState extends State<DriverTripDetailScreen> {
  Trip? _trip;
  bool _loading = true;
  String? _error;
  bool _updating = false;
  final _notesCtrl = TextEditingController();

  // ── GPS tracking ───────────────────────────────────────────────────────────
  final _tracker = DriverLocationTrackingService();
  String? _driverId; // Driver document _id (not User _id)

  @override
  void initState() {
    super.initState();
    _load();
    _loadDriverId();
  }

  @override
  void dispose() {
    _notesCtrl.dispose();
    _tracker.dispose();
    super.dispose();
  }

  // ── Load driver ID once for GPS calls ─────────────────────────────────────

  Future<void> _loadDriverId() async {
    try {
      final res = await DriverService.getMyProfile();
      if (!mounted) return;
      if (res['ok'] == true) {
        final data = res['data'] as Map<String, dynamic>?;
        final raw = data?['driver'] ?? data;
        if (raw is Map<String, dynamic>) {
          setState(() => _driverId = raw['_id']?.toString());
        }
      }
    } catch (_) {
      // Non-critical — GPS will simply not start if driverId is unavailable.
    }
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final res = await TripService.getTripById(widget.tripId);
    if (!mounted) return;
    if (res['ok'] == true) {
      final data = res['data'] as Map<String, dynamic>?;
      final raw = (data?['trip'] ?? data) as Map<String, dynamic>? ?? {};
      setState(() {
        _trip = Trip.fromJson(raw);
        _loading = false;
      });
    } else {
      setState(() {
        _error = res['message']?.toString();
        _loading = false;
      });
    }
  }

  // ── Update status ──────────────────────────────────────────────────────────

  Future<void> _updateStatus(String newStatus) async {
    final confirmed = await _confirmDialog(
      title: 'Confirm: $newStatus',
      message: 'Update this trip to ${newStatus.replaceAll('_', ' ')}?',
    );
    if (!confirmed || !mounted) return;

    setState(() => _updating = true);
    final notes =
        _notesCtrl.text.trim().isNotEmpty ? _notesCtrl.text.trim() : null;
    final res = await TripService.updateTripStatus(widget.tripId, newStatus,
        notes: notes);
    if (!mounted) return;
    setState(() => _updating = false);

    if (res['ok'] == true) {
      _snack('Trip updated to $newStatus', AppTheme.primary);
      _notesCtrl.clear();

      // ── GPS: start when trip goes IN_PROGRESS ──────────────────────────
      if (newStatus == 'IN_PROGRESS') {
        _startTracking();
      }

      // ── GPS: stop when trip reaches terminal state ─────────────────────
      if (newStatus == 'DELIVERED' || newStatus == 'CANCELLED') {
        await _tracker.stopTracking();
      }

      _load();
    } else {
      _snack(res['message']?.toString() ?? 'Update failed', AppTheme.error);
    }
  }

  Future<void> _cancel() async {
    final reason = await _reasonDialog('Cancel Trip');
    if (reason == null) return;
    setState(() => _updating = true);
    final res = await TripService.updateTripStatus(widget.tripId, 'CANCELLED',
        notes: reason.isNotEmpty ? reason : null);
    if (!mounted) return;
    setState(() => _updating = false);
    if (res['ok'] == true) {
      // Stop GPS on cancellation.
      await _tracker.stopTracking();
      _snack('Trip cancelled.', AppTheme.error);
      _load();
    } else {
      _snack(res['message']?.toString() ?? 'Cancel failed', AppTheme.error);
    }
  }

  // ── GPS helpers ────────────────────────────────────────────────────────────

  Future<void> _startTracking() async {
    if (_driverId == null) return; // Profile not loaded yet — skip silently

    final result = await _tracker.startTracking(
      driverId: _driverId!,
      tripId: widget.tripId,
    );

    if (!mounted) return;

    switch (result) {
      case TrackingStartResult.started:
      case TrackingStartResult.alreadyActive:
        // Normal — nothing to show.
        break;

      case TrackingStartResult.permissionDenied:
        _snack(
          'Location permission denied. '
          'GPS tracking is disabled for this trip.',
          AppTheme.driverColor,
        );

      case TrackingStartResult.permissionPermanentlyDenied:
        if (mounted) {
          showDialog<void>(
            context: context,
            builder: (_) => AlertDialog(
              title: const Text('Location Permission Required'),
              content: const Text(
                'Location access has been permanently denied. '
                'Please open app settings and grant location '
                'permission to enable live GPS tracking.',
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.pop(context),
                  child: const Text('Cancel'),
                ),
                ElevatedButton(
                  onPressed: () {
                    Navigator.pop(context);
                    Geolocator.openAppSettings();
                  },
                  child: const Text('Open Settings'),
                ),
              ],
            ),
          );
        }

      case TrackingStartResult.serviceDisabled:
        _snack(
          'Device location is turned off. '
          'Please enable GPS to use live tracking.',
          AppTheme.driverColor,
        );
    }
  }

  // ── Build ──────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      appBar: AppBar(
        title: const Text('Trip Details'),
        backgroundColor: AppTheme.surface,
        elevation: 0,
        actions: [
          // Show a small GPS indicator when tracking is active
          if (_tracker.isTracking)
            const Padding(
              padding: EdgeInsets.symmetric(horizontal: 8),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(Icons.gps_fixed, size: 16, color: AppTheme.primary),
                SizedBox(width: 4),
                Text('GPS',
                    style: TextStyle(fontSize: 11, color: AppTheme.primary)),
              ]),
            ),
          IconButton(
              icon: const Icon(Icons.refresh),
              onPressed: _loading ? null : _load),
        ],
        bottom: const PreferredSize(
          preferredSize: Size.fromHeight(1),
          child: Divider(height: 1, color: AppTheme.border),
        ),
      ),
      body: _loading
          ? const Center(
              child: CircularProgressIndicator(color: AppTheme.driverColor))
          : _error != null
              ? ErrorState(message: _error!, onRetry: _load)
              : _trip == null
                  ? const ErrorState(message: 'Trip not found.')
                  : _buildContent(),
    );
  }

  Widget _buildContent() {
    final t = _trip!;
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        // ── Status header ────────────────────────────────────────────────
        _card('Trip Status', [
          Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
            Text('ID: ${t.id.substring(0, 8)}…',
                style: const TextStyle(
                    fontSize: 12, color: AppTheme.textSecondary)),
            StatusBadge(t.status),
          ]),
          const SizedBox(height: 12),
          _buildTimeline(t),
        ]),
        const SizedBox(height: 14),

        // ── Active GPS indicator ─────────────────────────────────────────
        if (_tracker.isTracking) ...[
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(
              color: AppTheme.primaryLight,
              borderRadius: BorderRadius.circular(8),
              border:
                  Border.all(color: AppTheme.primary.withValues(alpha: 0.3)),
            ),
            child: const Row(children: [
              Icon(Icons.gps_fixed, size: 14, color: AppTheme.primary),
              SizedBox(width: 8),
              Text('Live GPS tracking active',
                  style: TextStyle(
                      fontSize: 12,
                      color: AppTheme.primary,
                      fontWeight: FontWeight.w500)),
            ]),
          ),
          const SizedBox(height: 14),
        ],

        // ── Cargo ────────────────────────────────────────────────────────
        if (t.cropName != null)
          _card('Cargo', [
            _row('Crop', t.cropName!),
            if (t.quantityTonnes != null)
              _row(
                  'Quantity', '${t.quantityTonnes!.toStringAsFixed(2)} Tonnes'),
          ]),
        if (t.cropName != null) const SizedBox(height: 14),

        // ── Vehicle ──────────────────────────────────────────────────────
        if (t.vehicleType != null || t.registrationNumber != null)
          _card('Vehicle', [
            if (t.vehicleType != null)
              _row('Type', t.vehicleType!.replaceAll('_', ' ')),
            if (t.registrationNumber != null)
              _row('Registration', t.registrationNumber!),
          ]),
        if (t.vehicleType != null) const SizedBox(height: 14),

        // ── Farmer ───────────────────────────────────────────────────────
        if (t.farmerName != null || t.farmerPhone != null)
          _card('Consignee (Farmer)', [
            if (t.farmerName != null) _row('Name', t.farmerName!),
            if (t.farmerPhone != null) _row('Phone', t.farmerPhone!),
          ]),
        if (t.farmerName != null) const SizedBox(height: 14),

        // ── Cost & dates ─────────────────────────────────────────────────
        _card('Details', [
          if (t.estimatedCost != null)
            _row('Est. Cost', '₹${t.estimatedCost!.toStringAsFixed(0)}'),
          _row('Assigned', _fmt(t.createdAt)),
          if (t.acceptedAt != null) _row('Accepted', _fmtStr(t.acceptedAt)),
          if (t.startedAt != null) _row('Started', _fmtStr(t.startedAt)),
          if (t.deliveredAt != null) _row('Delivered', _fmtStr(t.deliveredAt)),
          if (t.cancellationReason != null)
            _row('Cancelled: ', t.cancellationReason!),
        ]),
        const SizedBox(height: 14),

        // ── Delivery confirmation info ────────────────────────────────────
        if (t.status == 'DELIVERED') ...[
          _card('Delivery Confirmation', [
            if (t.deliveryConfirmation.isConfirmed)
              const Row(children: [
                Icon(Icons.check_circle, color: AppTheme.primary, size: 16),
                SizedBox(width: 8),
                Text('Confirmed by farmer',
                    style: TextStyle(
                        color: AppTheme.primary,
                        fontWeight: FontWeight.w600,
                        fontSize: 13)),
              ])
            else
              const Text('Awaiting farmer confirmation.',
                  style:
                      TextStyle(fontSize: 13, color: AppTheme.textSecondary)),
          ]),
          const SizedBox(height: 14),
        ],

        // ── Notes field (shown while IN_PROGRESS) ─────────────────────────
        if (t.status == 'IN_PROGRESS') ...[
          TextFormField(
            controller: _notesCtrl,
            maxLines: 3,
            decoration: const InputDecoration(
              labelText: 'Delivery Notes (optional)',
              hintText: 'e.g. goods delivered in good condition',
              prefixIcon: Icon(Icons.note_alt_outlined),
            ),
          ),
          const SizedBox(height: 14),
        ],

        // ── Primary action ────────────────────────────────────────────────
        _buildActions(t),
        const SizedBox(height: 24),
      ]),
    );
  }

  Widget _buildActions(Trip t) {
    final nextS = _nextStatus[t.status];
    final actionText = _actionLabel[nextS ?? ''];

    return Column(children: [
      if (nextS != null && !_updating)
        SizedBox(
          width: double.infinity,
          height: 52,
          child: ElevatedButton.icon(
            onPressed: () => _updateStatus(nextS),
            icon: Icon(
              nextS == 'ACCEPTED'
                  ? Icons.thumb_up_outlined
                  : nextS == 'IN_PROGRESS'
                      ? Icons.play_circle_outline
                      : Icons.local_shipping_outlined,
              size: 20,
            ),
            label: Text(actionText ?? nextS.replaceAll('_', ' ')),
            style: ElevatedButton.styleFrom(
              backgroundColor: AppTheme.driverColor,
              shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12)),
              textStyle:
                  const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
            ),
          ),
        ),

      if (_updating)
        const SizedBox(
          width: double.infinity,
          height: 52,
          child: Center(
            child: CircularProgressIndicator(color: AppTheme.driverColor),
          ),
        ),

      // Checkpoint button — only for ACCEPTED or IN_PROGRESS
      if (['ACCEPTED', 'IN_PROGRESS'].contains(t.status) && !_updating) ...[
        const SizedBox(height: 10),
        SizedBox(
          width: double.infinity,
          height: 44,
          child: OutlinedButton.icon(
            onPressed: _showRecordCheckpointDialog,
            icon: const Icon(Icons.add_location_alt_outlined, size: 18),
            label: const Text('Log Checkpoint / Issue'),
            style: OutlinedButton.styleFrom(
              foregroundColor: AppTheme.driverColor,
              side: const BorderSide(color: AppTheme.driverColor),
              shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10)),
            ),
          ),
        ),
      ],

      // Cancel button — only for ASSIGNED or ACCEPTED
      if (['ASSIGNED', 'ACCEPTED'].contains(t.status) && !_updating) ...[
        const SizedBox(height: 10),
        SizedBox(
          width: double.infinity,
          height: 44,
          child: OutlinedButton.icon(
            onPressed: _cancel,
            icon: const Icon(Icons.cancel_outlined, size: 18),
            label: const Text('Cancel Trip'),
            style: OutlinedButton.styleFrom(
              foregroundColor: AppTheme.error,
              side: const BorderSide(color: AppTheme.error),
              shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10)),
            ),
          ),
        ),
      ],
    ]);
  }

  // ── Timeline ───────────────────────────────────────────────────────────────

  Widget _buildTimeline(Trip t) {
    const steps = ['ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'DELIVERED'];
    final currentIdx = steps.indexOf(t.status);
    return Row(
      children: List.generate(steps.length * 2 - 1, (i) {
        if (i.isOdd) {
          final stepIdx = i ~/ 2;
          final done = currentIdx > stepIdx;
          return Expanded(
            child: Container(
                height: 2,
                color: done ? AppTheme.driverColor : AppTheme.border),
          );
        }
        final stepIdx = i ~/ 2;
        final done = currentIdx >= stepIdx;
        final label = steps[stepIdx]
            .replaceAll('_', ' ')
            .split(' ')
            .map((w) =>
                w.isEmpty ? '' : '${w[0]}${w.substring(1).toLowerCase()}')
            .join(' ');
        return Column(children: [
          Container(
            width: 22,
            height: 22,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: done ? AppTheme.driverColor : AppTheme.border,
            ),
            child: done
                ? const Icon(Icons.check, size: 12, color: Colors.white)
                : null,
          ),
          const SizedBox(height: 4),
          Text(label,
              textAlign: TextAlign.center,
              style: TextStyle(
                  fontSize: 9,
                  color: done ? AppTheme.driverColor : AppTheme.textHint)),
        ]);
      }),
    );
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  Widget _card(String title, List<Widget> children) => Container(
        width: double.infinity,
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: AppTheme.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppTheme.border),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title,
              style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: AppTheme.textSecondary)),
          const Divider(height: 14, color: AppTheme.border),
          ...children,
        ]),
      );

  Widget _row(String k, String v) => Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(
              width: 110,
              child: Text(k,
                  style: const TextStyle(
                      fontSize: 13, color: AppTheme.textSecondary))),
          Expanded(
              child: Text(v,
                  style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w500,
                      color: AppTheme.textPrimary))),
        ]),
      );

  String _fmt(DateTime dt) => '${dt.day.toString().padLeft(2, '0')}/'
      '${dt.month.toString().padLeft(2, '0')}/${dt.year}  '
      '${dt.hour.toString().padLeft(2, '0')}:'
      '${dt.minute.toString().padLeft(2, '0')}';

  String _fmtStr(String? iso) {
    if (iso == null) return '';
    try {
      return _fmt(DateTime.parse(iso));
    } catch (_) {
      return iso;
    }
  }

  Future<bool> _confirmDialog(
      {required String title, required String message}) async {
    return await showDialog<bool>(
          context: context,
          builder: (_) => AlertDialog(
            title: Text(title),
            content: Text(message),
            actions: [
              TextButton(
                  onPressed: () => Navigator.pop(context, false),
                  child: const Text('Cancel')),
              ElevatedButton(
                onPressed: () => Navigator.pop(context, true),
                style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.driverColor),
                child: const Text('Confirm'),
              ),
            ],
          ),
        ) ??
        false;
  }

  Future<String?> _reasonDialog(String title) async {
    final ctrl = TextEditingController();
    return showDialog<String>(
      context: context,
      builder: (_) => AlertDialog(
        title: Text(title),
        content: TextField(
          controller: ctrl,
          maxLines: 3,
          decoration: const InputDecoration(
            hintText: 'Reason (optional)',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Back')),
          ElevatedButton(
            onPressed: () => Navigator.pop(context, ctrl.text),
            style: ElevatedButton.styleFrom(backgroundColor: AppTheme.error),
            child: const Text('Cancel Trip'),
          ),
        ],
      ),
    );
  }

  Future<void> _showRecordCheckpointDialog() async {
    final t = _trip;
    if (t == null) return;

    final availableTypes = t.status == 'ACCEPTED'
        ? [
            {'type': 'EN_ROUTE', 'label': 'En Route to Pickup'},
            {'type': 'PICKED_UP', 'label': 'Cargo Picked Up'},
            {'type': 'EXCEPTION', 'label': 'Report Delay / Issue'},
          ]
        : [
            {'type': 'PICKED_UP', 'label': 'Cargo Picked Up'},
            {'type': 'IN_TRANSIT', 'label': 'In Transit Checkpoint'},
            {'type': 'NEAR_DEST', 'label': 'Near Destination'},
            {'type': 'DELIVERED', 'label': 'Delivered at Destination'},
            {'type': 'EXCEPTION', 'label': 'Report Delay / Issue'},
          ];

    String selectedType = availableTypes.first['type']!;
    final notesController = TextEditingController();
    bool includeGps = true;
    bool submitting = false;

    await showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setDialogState) {
          return AlertDialog(
            title: const Text('Record Tracking Event',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Select Event Type',
                      style: TextStyle(
                          fontSize: 12, color: AppTheme.textSecondary)),
                  const SizedBox(height: 6),
                  DropdownButtonFormField<String>(
                    initialValue: selectedType,
                    isExpanded: true,
                    items: availableTypes
                        .map((e) => DropdownMenuItem(
                              value: e['type'],
                              child: Text(e['label']!,
                                  style: const TextStyle(fontSize: 14)),
                            ))
                        .toList(),
                    onChanged: (val) {
                      if (val != null) {
                        setDialogState(() => selectedType = val);
                      }
                    },
                    decoration: const InputDecoration(
                      contentPadding:
                          EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    ),
                  ),
                  const SizedBox(height: 14),
                  TextField(
                    controller: notesController,
                    maxLines: 2,
                    decoration: InputDecoration(
                      labelText: selectedType == 'EXCEPTION'
                          ? 'Reason / Details *'
                          : 'Notes (optional)',
                      hintText: selectedType == 'EXCEPTION'
                          ? 'e.g. flat tyre, heavy rain delay'
                          : 'e.g. passed toll plaza',
                    ),
                  ),
                  const SizedBox(height: 10),
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Attach current GPS location',
                        style: TextStyle(fontSize: 13)),
                    value: includeGps,
                    onChanged: (v) =>
                        setDialogState(() => includeGps = v ?? true),
                  ),
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: submitting
                    ? null
                    : () {
                        if (ctx.mounted) Navigator.pop(ctx);
                      },
                child: const Text('Cancel'),
              ),
              ElevatedButton(
                onPressed: submitting
                    ? null
                    : () async {
                        if (selectedType == 'EXCEPTION' &&
                            notesController.text.trim().isEmpty) {
                          if (ctx.mounted) {
                            ScaffoldMessenger.of(ctx).showSnackBar(
                              const SnackBar(
                                  content: Text(
                                      'Please enter details for the exception.')),
                            );
                          }
                          return;
                        }

                        setDialogState(() => submitting = true);
                        double? lat;
                        double? lng;

                        if (includeGps) {
                          try {
                            final pos = await Geolocator.getCurrentPosition(
                              locationSettings: const LocationSettings(
                                accuracy: LocationAccuracy.medium,
                                timeLimit: Duration(seconds: 5),
                              ),
                            );
                            lat = pos.latitude;
                            lng = pos.longitude;
                          } catch (_) {
                            // Non-blocking: location optional
                          }
                        }

                        final res = await TrackingService.createEvent(
                          tripId: widget.tripId,
                          eventType: selectedType,
                          latitude: lat,
                          longitude: lng,
                          notes: notesController.text.trim().isNotEmpty
                              ? notesController.text.trim()
                              : null,
                        );

                        if (ctx.mounted) {
                          Navigator.pop(ctx);
                        }

                        if (!mounted) return;

                        if (res['ok'] == true) {
                          _snack('Tracking event recorded.', AppTheme.primary);
                          _load();
                        } else {
                          _snack(
                              res['message']?.toString() ??
                                  'Failed to record event.',
                              AppTheme.error);
                        }
                      },
                style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.driverColor),
                child: submitting
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(
                            strokeWidth: 2, color: Colors.white))
                    : const Text('Submit'),
              ),
            ],
          );
        },
      ),
    );
  }

  void _snack(String msg, Color color) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(msg),
      backgroundColor: color,
      behavior: SnackBarBehavior.floating,
    ));
  }
}
