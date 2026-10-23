import 'dart:async';
import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../models/trip.dart';
import '../../services/invoice_service.dart';
import '../../services/tracking_service.dart';
import '../../services/trip_service.dart';
import '../../shared/empty_state.dart';
import '../../shared/status_badge.dart';
import '../invoice/invoice_detail_screen.dart';

/// Trip Tracking Screen — shown to Farmer/Buyer for their active trip.
///
/// Tracking visualization:
///   - Polls GET /api/v1/tracking/trip/:tripId/latest every 30 seconds
///     while the trip is active (ASSIGNED, ACCEPTED, IN_PROGRESS).
///   - Displays the driver's current GPS coordinates and last-updated time.
///   - Displays the latest tracking event type, notes, and location address.
///   - Shows full event history (chronological) fetched once on load.
///   - Polling is periodic HTTP — NOT real-time (no socket_io_client available).
///   - Timer is cancelled on dispose to prevent memory leaks.
///   - Gracefully handles null location (driver hasn't sent GPS yet).
class TripTrackingScreen extends StatefulWidget {
  final String tripId;
  const TripTrackingScreen({super.key, required this.tripId});
  @override
  State<TripTrackingScreen> createState() => _State();
}

class _State extends State<TripTrackingScreen> {
  Trip? _trip;
  LatestTracking? _latest;
  List<TrackingEvent> _history = [];

  bool _loading = true;
  bool _loadingTracking = false;
  String? _error;
  bool _confirming = false;
  final _notesCtrl = TextEditingController();

  Timer? _pollTimer;

  static const _pollInterval = Duration(seconds: 30);
  static const _statusOrder = [
    'ASSIGNED',
    'ACCEPTED',
    'IN_PROGRESS',
    'DELIVERED'
  ];

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    _notesCtrl.dispose();
    super.dispose();
  }

  // ── Trip load ──────────────────────────────────────────────────────────────

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final res = await TripService.getTripById(widget.tripId);
    if (!mounted) return;
    if (res['ok'] == true) {
      final raw = res['data'];
      final map = (raw is Map<String, dynamic> && raw.containsKey('trip'))
          ? raw['trip'] as Map<String, dynamic>
          : raw as Map<String, dynamic>;
      final trip = Trip.fromJson(map);
      setState(() {
        _trip = trip;
        _loading = false;
      });
      // Start tracking for active trips
      await _loadTracking();
      if (trip.isActive) _startPolling();
    } else {
      setState(() {
        _error = res['message']?.toString();
        _loading = false;
      });
    }
  }

  // ── Tracking load ──────────────────────────────────────────────────────────

  Future<void> _loadTracking() async {
    setState(() => _loadingTracking = true);
    // Run latest + history fetch concurrently
    final results = await Future.wait([
      TrackingService.fetchLatest(widget.tripId),
      TrackingService.fetchHistory(widget.tripId),
    ]);
    if (!mounted) return;
    setState(() {
      _latest = results[0] as LatestTracking?;
      _history = results[1] as List<TrackingEvent>;
      _loadingTracking = false;
    });
  }

  Future<void> _refreshTracking() async {
    final latest = await TrackingService.fetchLatest(widget.tripId);
    if (!mounted) return;
    setState(() => _latest = latest);
  }

  // ── Polling ────────────────────────────────────────────────────────────────

  void _startPolling() {
    _pollTimer?.cancel();
    _pollTimer = Timer.periodic(_pollInterval, (_) {
      if (mounted && (_trip?.isActive ?? false)) {
        _refreshTracking();
      } else {
        _pollTimer?.cancel();
      }
    });
  }

  // ── Delivery confirm ───────────────────────────────────────────────────────

  Future<void> _confirmDelivery() async {
    setState(() => _confirming = true);
    final res = await TripService.confirmDelivery(
      widget.tripId,
      notes: _notesCtrl.text.trim().isEmpty ? null : _notesCtrl.text.trim(),
    );
    if (!mounted) return;
    setState(() => _confirming = false);
    if (res['ok'] == true) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
          content: Text('Delivery confirmed!'),
          backgroundColor: AppTheme.primary,
          behavior: SnackBarBehavior.floating));
      _pollTimer?.cancel(); // stop polling after delivery confirmed
      _load();
    } else {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(res['message']?.toString() ?? 'Confirm failed'),
          backgroundColor: AppTheme.error));
    }
  }

  Future<void> _viewInvoice() async {
    final invoice = await InvoiceService.getInvoiceForTrip(widget.tripId);
    if (!mounted) return;
    if (invoice != null) {
      final changed = await Navigator.push<bool>(
          context,
          MaterialPageRoute(
              builder: (_) => InvoiceDetailScreen(invoiceId: invoice.id)));
      if (changed == true && mounted) {
        _load();
      }
    } else {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
        content: Text(
            'No invoice has been issued yet. Please wait for the provider.'),
        behavior: SnackBarBehavior.floating,
      ));
    }
  }

  // ── Build ──────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      appBar: AppBar(
        title: const Text('Trip Tracking'),
        backgroundColor: AppTheme.surface,
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () async {
              await _load();
            },
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? ErrorState(message: _error!, onRetry: _load)
              : _buildBody(),
    );
  }

  Widget _buildBody() {
    final t = _trip!;
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        // ── Status header ──────────────────────────────────────────────────
        Container(
          padding: const EdgeInsets.all(16),
          width: double.infinity,
          decoration: BoxDecoration(
              color: AppTheme.surface,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: AppTheme.border)),
          child:
              Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
            const Text('Trip Status',
                style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
            StatusBadge(t.status),
          ]),
        ),
        const SizedBox(height: 16),

        // ── Live location panel (active trips only) ────────────────────────
        if (t.isActive || t.status == 'DELIVERED') ...[
          _buildLocationPanel(),
          const SizedBox(height: 16),
        ],

        // ── Timeline ──────────────────────────────────────────────────────
        _buildTimeline(t),
        const SizedBox(height: 16),

        // ── Tracking event history ─────────────────────────────────────────
        if (_history.isNotEmpty) ...[
          _buildEventHistory(),
          const SizedBox(height: 16),
        ],

        // ── Vehicle / provider info ────────────────────────────────────────
        if (t.vehicleType != null || t.registrationNumber != null)
          _card('Vehicle', [
            if (t.vehicleType != null)
              _info('Type', t.vehicleType!.replaceAll('_', ' ')),
            if (t.registrationNumber != null)
              _info('Reg No', t.registrationNumber!),
          ]),
        const SizedBox(height: 12),
        if (t.companyName != null)
          _card('Provider', [_info('Company', t.companyName!)]),
        if (t.deliveryNotes != null) ...[
          const SizedBox(height: 12),
          _card('Notes', [_info('Delivery', t.deliveryNotes!)]),
        ],

        // ── Confirmed delivery banner ──────────────────────────────────────
        if (t.deliveryConfirmation.isConfirmed) ...[
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.all(16),
            width: double.infinity,
            decoration: BoxDecoration(
                color: AppTheme.primaryLight,
                borderRadius: BorderRadius.circular(12),
                border:
                    Border.all(color: AppTheme.primary.withValues(alpha: 0.3))),
            child: const Row(children: [
              Icon(Icons.check_circle, color: AppTheme.primary),
              SizedBox(width: 10),
              Text('Delivery confirmed by you',
                  style: TextStyle(
                      color: AppTheme.primary, fontWeight: FontWeight.w600)),
            ]),
          ),
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity,
            height: 44,
            child: OutlinedButton.icon(
              onPressed: _viewInvoice,
              icon: const Icon(Icons.receipt_long_outlined, size: 18),
              label: const Text('View Invoice'),
              style: OutlinedButton.styleFrom(
                foregroundColor: const Color(0xFF7C3AED),
                side: const BorderSide(color: Color(0xFF7C3AED)),
                shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(10)),
              ),
            ),
          ),
        ],

        // ── Confirm delivery action ────────────────────────────────────────
        if (t.canConfirmDelivery) ...[
          const SizedBox(height: 20),
          const Text('Confirm Delivery',
              style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                  color: AppTheme.textPrimary)),
          const SizedBox(height: 10),
          TextField(
            controller: _notesCtrl,
            decoration: const InputDecoration(
                labelText: 'Delivery notes (optional)',
                hintText: 'e.g. received in good condition'),
            maxLines: 2,
          ),
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity,
            height: 50,
            child: ElevatedButton.icon(
              onPressed: _confirming ? null : _confirmDelivery,
              icon: _confirming
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(
                          color: Colors.white, strokeWidth: 2))
                  : const Icon(Icons.check_circle_outline, size: 18),
              label: const Text('Confirm Delivery'),
              style:
                  ElevatedButton.styleFrom(backgroundColor: AppTheme.primary),
            ),
          ),
        ],
        const SizedBox(height: 20),
      ]),
    );
  }

  // ── Location panel ─────────────────────────────────────────────────────────

  Widget _buildLocationPanel() {
    final loc = _latest?.driverLocation;
    final event = _latest?.latestEvent;
    final isLive = _trip?.isActive ?? false;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
            color: isLive
                ? AppTheme.primary.withValues(alpha: 0.4)
                : AppTheme.border),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        // Header row
        Row(children: [
          Container(
            width: 32,
            height: 32,
            decoration: BoxDecoration(
              color: isLive ? AppTheme.primaryLight : const Color(0xFFF3F4F6),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Icon(
              isLive ? Icons.location_on : Icons.location_off_outlined,
              size: 16,
              color: isLive ? AppTheme.primary : AppTheme.textSecondary,
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              isLive ? 'Driver Location' : 'Last Known Location',
              style: const TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                  color: AppTheme.textPrimary),
            ),
          ),
          // Polling badge or loading indicator
          if (_loadingTracking)
            const SizedBox(
                width: 16,
                height: 16,
                child: CircularProgressIndicator(
                    strokeWidth: 2, color: AppTheme.primary))
          else if (isLive)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: AppTheme.primaryLight,
                borderRadius: BorderRadius.circular(20),
              ),
              child: const Text('Auto-refresh 30s',
                  style: TextStyle(
                      fontSize: 10,
                      color: AppTheme.primary,
                      fontWeight: FontWeight.w600)),
            ),
        ]),

        const SizedBox(height: 12),

        // Location data or unavailable state
        if (loc != null) ...[
          // Coordinates row
          Row(children: [
            const Icon(Icons.my_location,
                size: 13, color: AppTheme.textSecondary),
            const SizedBox(width: 6),
            Expanded(
              child: Text(
                '${loc.latStr}° N,  ${loc.lngStr}° E',
                style: const TextStyle(
                    fontSize: 13,
                    fontFamily: 'monospace',
                    color: AppTheme.textPrimary,
                    letterSpacing: 0.3),
              ),
            ),
          ]),
          if (loc.updatedAt != null) ...[
            const SizedBox(height: 4),
            Row(children: [
              const Icon(Icons.access_time,
                  size: 12, color: AppTheme.textSecondary),
              const SizedBox(width: 6),
              Text(
                'Updated ${_fmtRelative(loc.updatedAt!)}',
                style: const TextStyle(
                    fontSize: 11, color: AppTheme.textSecondary),
              ),
              if (DateTime.now().difference(loc.updatedAt!).inMinutes > 15) ...[
                const SizedBox(width: 8),
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: BoxDecoration(
                    color: Colors.amber.withValues(alpha: 0.15),
                    borderRadius: BorderRadius.circular(4),
                  ),
                  child: const Text(
                    'Stale Fix (>15m)',
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w600,
                      color: Colors.amber,
                    ),
                  ),
                ),
              ],
            ]),
          ],
        ] else ...[
          const Row(children: [
            Icon(Icons.location_searching,
                size: 14, color: AppTheme.textSecondary),
            SizedBox(width: 8),
            Expanded(
              child: Text(
                'Driver location not yet available.\nLocation updates when the driver\'s GPS is active.',
                style: TextStyle(
                    fontSize: 12, color: AppTheme.textSecondary, height: 1.5),
              ),
            ),
          ]),
        ],

        // Latest event badge
        if (event != null) ...[
          const SizedBox(height: 12),
          const Divider(height: 1, color: AppTheme.border),
          const SizedBox(height: 12),
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(
                color: event.isException
                    ? AppTheme.error.withValues(alpha: 0.1)
                    : const Color(0xFFEFF6FF),
                borderRadius: BorderRadius.circular(6),
                border: Border.all(
                    color: event.isException
                        ? AppTheme.error.withValues(alpha: 0.4)
                        : const Color(0xFF2563EB).withValues(alpha: 0.3)),
              ),
              child: Text(
                event.label,
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                  color: event.isException
                      ? AppTheme.error
                      : const Color(0xFF2563EB),
                ),
              ),
            ),
            if (event.address != null) ...[
              const SizedBox(width: 8),
              Expanded(
                child: Text(event.address!,
                    style: const TextStyle(
                        fontSize: 12, color: AppTheme.textSecondary),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis),
              ),
            ],
          ]),
          if (event.notes.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(event.notes,
                style: const TextStyle(
                    fontSize: 12,
                    color: AppTheme.textSecondary,
                    fontStyle: FontStyle.italic)),
          ],
        ] else if (_latest != null &&
            _latest!.isEmpty &&
            !_loadingTracking) ...[
          const SizedBox(height: 12),
          const Divider(height: 1, color: AppTheme.border),
          const SizedBox(height: 12),
          const Row(children: [
            Icon(Icons.info_outline, size: 13, color: AppTheme.textSecondary),
            SizedBox(width: 6),
            Expanded(
              child: Text(
                'No tracking events recorded yet.',
                style: TextStyle(fontSize: 12, color: AppTheme.textSecondary),
              ),
            ),
          ]),
        ],
      ]),
    );
  }

  // ── Event history ──────────────────────────────────────────────────────────

  Widget _buildEventHistory() {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
          color: AppTheme.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppTheme.border)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Text('Tracking History',
            style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: AppTheme.textSecondary)),
        const SizedBox(height: 12),
        ..._history.map((e) => _EventRow(event: e)),
      ]),
    );
  }

  // ── Trip timeline ──────────────────────────────────────────────────────────

  Widget _buildTimeline(Trip t) {
    final currentIdx = _statusOrder.indexOf(t.status);
    return Container(
      padding: const EdgeInsets.all(16),
      width: double.infinity,
      decoration: BoxDecoration(
          color: AppTheme.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppTheme.border)),
      child: Column(
        children: List.generate(_statusOrder.length, (i) {
          final s = _statusOrder[i];
          final done =
              i < currentIdx || (i == currentIdx && t.status == 'DELIVERED');
          final active = i == currentIdx;
          final color = done
              ? AppTheme.primary
              : active
                  ? const Color(0xFF2563EB)
                  : AppTheme.border;
          return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Column(children: [
              Container(
                width: 24,
                height: 24,
                decoration: BoxDecoration(
                  color: done
                      ? AppTheme.primary
                      : active
                          ? const Color(0xFFEFF6FF)
                          : const Color(0xFFF3F4F6),
                  shape: BoxShape.circle,
                  border: Border.all(color: color, width: 2),
                ),
                child: done
                    ? const Icon(Icons.check, size: 14, color: Colors.white)
                    : null,
              ),
              if (i < _statusOrder.length - 1)
                Container(
                    width: 2,
                    height: 28,
                    color: i < currentIdx ? AppTheme.primary : AppTheme.border),
            ]),
            const SizedBox(width: 12),
            Padding(
              padding: const EdgeInsets.only(top: 3, bottom: 28),
              child: Text(
                s
                    .replaceAll('_', ' ')
                    .split(' ')
                    .map((w) => w.isEmpty
                        ? ''
                        : '${w[0].toUpperCase()}${w.substring(1).toLowerCase()}')
                    .join(' '),
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: active ? FontWeight.w600 : FontWeight.normal,
                  color: active
                      ? const Color(0xFF2563EB)
                      : done
                          ? AppTheme.textPrimary
                          : AppTheme.textHint,
                ),
              ),
            ),
          ]);
        }),
      ),
    );
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  Widget _card(String title, List<Widget> rows) => Container(
        width: double.infinity,
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
            color: AppTheme.surface,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: AppTheme.border)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title,
              style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  color: AppTheme.textSecondary)),
          const SizedBox(height: 10),
          ...rows,
        ]),
      );

  Widget _info(String k, String v) => Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(
              width: 80,
              child: Text(k,
                  style: const TextStyle(
                      fontSize: 13, color: AppTheme.textSecondary))),
          Expanded(
              child: Text(v,
                  style: const TextStyle(
                      fontSize: 13, color: AppTheme.textPrimary))),
        ]),
      );

  /// Human-readable relative time label (e.g. "2 min ago", "just now").
  String _fmtRelative(DateTime dt) {
    final diff = DateTime.now().difference(dt);
    if (diff.inSeconds < 60) return 'just now';
    if (diff.inMinutes < 60) return '${diff.inMinutes} min ago';
    if (diff.inHours < 24) return '${diff.inHours}h ago';
    return '${dt.day.toString().padLeft(2, '0')}/${dt.month.toString().padLeft(2, '0')}/${dt.year}';
  }
}

// ── Event row widget ───────────────────────────────────────────────────────────

class _EventRow extends StatelessWidget {
  final TrackingEvent event;
  const _EventRow({required this.event});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        // Icon
        Container(
          width: 28,
          height: 28,
          decoration: BoxDecoration(
            color: event.isException
                ? AppTheme.error.withValues(alpha: 0.1)
                : AppTheme.primaryLight,
            shape: BoxShape.circle,
          ),
          child: Icon(
            _iconFor(event.eventType),
            size: 14,
            color: event.isException ? AppTheme.error : AppTheme.primary,
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(
                child: Text(
                  event.label,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: event.isException
                        ? AppTheme.error
                        : AppTheme.textPrimary,
                  ),
                ),
              ),
              Text(
                _fmtTime(event.occurredAt),
                style: const TextStyle(
                    fontSize: 11, color: AppTheme.textSecondary),
              ),
            ]),
            if (event.address != null) ...[
              const SizedBox(height: 2),
              Text(event.address!,
                  style: const TextStyle(
                      fontSize: 11, color: AppTheme.textSecondary)),
            ],
            if (event.notes.isNotEmpty) ...[
              const SizedBox(height: 2),
              Text(event.notes,
                  style: const TextStyle(
                      fontSize: 11,
                      color: AppTheme.textSecondary,
                      fontStyle: FontStyle.italic)),
            ],
          ]),
        ),
      ]),
    );
  }

  IconData _iconFor(String type) => switch (type) {
        'EN_ROUTE' => Icons.directions_car_outlined,
        'PICKED_UP' => Icons.inventory_2_outlined,
        'IN_TRANSIT' => Icons.local_shipping_outlined,
        'NEAR_DEST' => Icons.near_me_outlined,
        'DELIVERED' => Icons.check_circle_outline,
        'EXCEPTION' => Icons.warning_amber_outlined,
        _ => Icons.radio_button_checked,
      };

  String _fmtTime(DateTime dt) =>
      '${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')} '
      '${dt.day.toString().padLeft(2, '0')}/${dt.month.toString().padLeft(2, '0')}';
}
