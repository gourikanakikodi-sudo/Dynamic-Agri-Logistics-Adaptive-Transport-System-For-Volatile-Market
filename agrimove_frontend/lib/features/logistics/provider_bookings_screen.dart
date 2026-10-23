import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../models/booking.dart';
import '../../services/booking_service.dart';
import '../../services/trip_service.dart';
import '../../shared/empty_state.dart';
import '../../shared/status_badge.dart';

class ProviderBookingsScreen extends StatefulWidget {
  const ProviderBookingsScreen({super.key});

  @override
  State<ProviderBookingsScreen> createState() => _ProviderBookingsScreenState();
}

class _ProviderBookingsScreenState extends State<ProviderBookingsScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tab;

  // Tab 0 = Pending, Tab 1 = Confirmed, Tab 2 = Completed/Other
  final List<String?> _statuses = ['PENDING', 'CONFIRMED', null];
  final List<List<Booking>> _lists = [[], [], []];
  final List<bool> _loading = [true, true, true];
  final List<String?> _errors = [null, null, null];

  @override
  void initState() {
    super.initState();
    _tab = TabController(length: 3, vsync: this);
    _loadAll();
  }

  @override
  void dispose() {
    _tab.dispose();
    super.dispose();
  }

  Future<void> _loadAll() async {
    for (var i = 0; i < 3; i++) {
      _loadTab(i);
    }
  }

  Future<void> _loadTab(int i) async {
    setState(() {
      _loading[i] = true;
      _errors[i] = null;
    });
    final res =
        await BookingService.listBookings(status: _statuses[i], limit: 50);
    if (!mounted) return;
    if (res['ok'] == true) {
      setState(() {
        _lists[i] = BookingService.parseList(res);
        _loading[i] = false;
      });
    } else {
      setState(() {
        _errors[i] = res['message']?.toString();
        _loading[i] = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      body: Column(
        children: [
          _buildHeader(),
          TabBar(
            controller: _tab,
            labelColor: const Color(0xFF7C3AED),
            unselectedLabelColor: AppTheme.textSecondary,
            indicatorColor: const Color(0xFF7C3AED),
            tabs: [
              Tab(text: 'Pending (${_lists[0].length})'),
              Tab(text: 'Confirmed (${_lists[1].length})'),
              const Tab(text: 'History'),
            ],
          ),
          Expanded(
            child: TabBarView(
              controller: _tab,
              children: List.generate(3, (i) => _buildList(i)),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildHeader() {
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
      color: AppTheme.surface,
      child: const Row(
        children: [
          Icon(Icons.book_outlined, size: 20, color: Color(0xFF7C3AED)),
          SizedBox(width: 8),
          Text('Bookings',
              style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w600,
                  color: AppTheme.textPrimary)),
        ],
      ),
    );
  }

  Widget _buildList(int i) {
    if (_loading[i]) {
      return const Center(
          child: CircularProgressIndicator(color: AppTheme.primary));
    }
    if (_errors[i] != null) {
      return ErrorState(message: _errors[i]!, onRetry: () => _loadTab(i));
    }
    if (_lists[i].isEmpty) {
      return EmptyState(
        icon: Icons.book_outlined,
        title: 'No bookings',
        subtitle: i == 0
            ? 'No pending bookings awaiting your confirmation.'
            : i == 1
                ? 'No confirmed bookings right now.'
                : 'No completed or cancelled bookings.',
      );
    }
    return RefreshIndicator(
      onRefresh: () => _loadTab(i),
      color: AppTheme.primary,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _lists[i].length,
        itemBuilder: (_, j) => _BookingCard(
          booking: _lists[i][j],
          isPending: i == 0,
          isConfirmed: i == 1,
          onAction: () {
            _loadTab(i);
            _loadTab(1);
          },
        ),
      ),
    );
  }
}

// ── Booking Card ────────────────────────────────────────────────────────────────

class _BookingCard extends StatefulWidget {
  final Booking booking;
  final bool isPending;
  final bool isConfirmed;
  final VoidCallback onAction;
  const _BookingCard({
    required this.booking,
    required this.isPending,
    required this.isConfirmed,
    required this.onAction,
  });

  @override
  State<_BookingCard> createState() => _BookingCardState();
}

class _BookingCardState extends State<_BookingCard> {
  bool _loading = false;

  Future<void> _confirm() async {
    setState(() => _loading = true);
    final res = await BookingService.confirmBooking(widget.booking.id);
    if (!mounted) return;
    setState(() => _loading = false);
    if (res['ok'] == true) {
      _snack('Booking confirmed!', AppTheme.primary);
      widget.onAction();
    } else {
      _snack(res['message']?.toString() ?? 'Failed', AppTheme.error);
    }
  }

  Future<void> _reject() async {
    final reason = await _reasonDialog('Reject Booking');
    if (reason == null) return;
    setState(() => _loading = true);
    final res =
        await BookingService.rejectBooking(widget.booking.id, reason: reason);
    if (!mounted) return;
    setState(() => _loading = false);
    if (res['ok'] == true) {
      _snack('Booking rejected.', AppTheme.error);
      widget.onAction();
    } else {
      _snack(res['message']?.toString() ?? 'Failed', AppTheme.error);
    }
  }

  Future<void> _createTrip() async {
    final res = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => _CreateTripDialog(bookingId: widget.booking.id),
    );
    if (res == null) return;
    setState(() => _loading = true);
    final tripRes = await TripService.createTrip(
      widget.booking.id,
      driverId: res['driverId'] as String?,
    );
    if (!mounted) return;
    setState(() => _loading = false);
    if (tripRes['ok'] == true) {
      _snack('Trip created!', AppTheme.primary);
      widget.onAction();
    } else {
      _snack(tripRes['message']?.toString() ?? 'Failed', AppTheme.error);
    }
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
              child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () => Navigator.pop(context, ctrl.text.trim()),
            child: const Text('Confirm'),
          ),
        ],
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

  @override
  Widget build(BuildContext context) {
    final b = widget.booking;
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      elevation: 0,
      shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: const BorderSide(color: AppTheme.border)),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(
                    color: const Color(0xFFF5F3FF),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: const Icon(Icons.book_outlined,
                      size: 18, color: Color(0xFF7C3AED)),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        b.vehicleType != null
                            ? '${b.vehicleType} — ${b.registrationNumber ?? ''}'
                            : 'Booking #${b.id.substring(0, 8)}',
                        style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: AppTheme.textPrimary),
                      ),
                      Text(
                        _fmtDate(b.createdAt),
                        style: const TextStyle(
                            fontSize: 11, color: AppTheme.textSecondary),
                      ),
                    ],
                  ),
                ),
                StatusBadge(b.status),
              ],
            ),
            if (b.estimatedCost != null) ...[
              const SizedBox(height: 8),
              Row(children: [
                const Icon(Icons.currency_rupee,
                    size: 13, color: AppTheme.textSecondary),
                Text(
                  'Est. ₹${b.estimatedCost!.toStringAsFixed(0)}',
                  style: const TextStyle(
                      fontSize: 12, color: AppTheme.textSecondary),
                ),
                if (b.matchingMode != null) ...[
                  const SizedBox(width: 12),
                  const Icon(Icons.auto_awesome,
                      size: 13, color: AppTheme.textSecondary),
                  Text(
                    b.matchingMode!,
                    style: const TextStyle(
                        fontSize: 11, color: AppTheme.textSecondary),
                  ),
                ],
              ]),
            ],
            if (_loading) ...[
              const SizedBox(height: 12),
              const LinearProgressIndicator(color: AppTheme.primary),
            ] else if (widget.isPending) ...[
              const SizedBox(height: 12),
              Row(children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: _reject,
                    style: OutlinedButton.styleFrom(
                      foregroundColor: AppTheme.error,
                      side: const BorderSide(color: AppTheme.error),
                      minimumSize: const Size(0, 36),
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(8)),
                    ),
                    child: const Text('Reject', style: TextStyle(fontSize: 13)),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: ElevatedButton(
                    onPressed: _confirm,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppTheme.primary,
                      minimumSize: const Size(0, 36),
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(8)),
                    ),
                    child:
                        const Text('Confirm', style: TextStyle(fontSize: 13)),
                  ),
                ),
              ]),
            ] else if (widget.isConfirmed && b.tripId == null) ...[
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: _createTrip,
                  icon: const Icon(Icons.add_road, size: 16),
                  label:
                      const Text('Create Trip', style: TextStyle(fontSize: 13)),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF2563EB),
                    minimumSize: const Size(0, 36),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(8)),
                  ),
                ),
              ),
            ] else if (widget.isConfirmed && b.tripId != null) ...[
              const SizedBox(height: 8),
              Row(children: [
                const Icon(Icons.check_circle_outline,
                    size: 14, color: AppTheme.primary),
                const SizedBox(width: 6),
                Text('Trip created — ID: ${b.tripId!.substring(0, 8)}...',
                    style:
                        const TextStyle(fontSize: 12, color: AppTheme.primary)),
              ]),
            ],
          ],
        ),
      ),
    );
  }

  String _fmtDate(DateTime dt) => '${dt.day.toString().padLeft(2, '0')}/'
      '${dt.month.toString().padLeft(2, '0')}/'
      '${dt.year}';
}

// ── Create Trip Dialog ──────────────────────────────────────────────────────────

class _CreateTripDialog extends StatefulWidget {
  final String bookingId;
  const _CreateTripDialog({required this.bookingId});

  @override
  State<_CreateTripDialog> createState() => _CreateTripDialogState();
}

class _CreateTripDialogState extends State<_CreateTripDialog> {
  final _driverIdCtrl = TextEditingController();

  @override
  void dispose() {
    _driverIdCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Create Trip'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Optionally assign a driver to this trip.',
            style: TextStyle(fontSize: 13, color: AppTheme.textSecondary),
          ),
          const SizedBox(height: 14),
          TextField(
            controller: _driverIdCtrl,
            decoration: const InputDecoration(
              labelText: 'Driver ID (optional)',
              hintText: 'Leave blank to assign later',
              border: OutlineInputBorder(),
              prefixIcon: Icon(Icons.person_outline),
            ),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Cancel'),
        ),
        ElevatedButton(
          onPressed: () => Navigator.pop(context, {
            'driverId': _driverIdCtrl.text.trim().isNotEmpty
                ? _driverIdCtrl.text.trim()
                : null,
          }),
          child: const Text('Create Trip'),
        ),
      ],
    );
  }
}
