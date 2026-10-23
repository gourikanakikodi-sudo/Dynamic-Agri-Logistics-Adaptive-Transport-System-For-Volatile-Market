import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../models/trip.dart';
import '../../services/invoice_service.dart';
import '../../services/trip_service.dart';
import '../../shared/empty_state.dart';
import '../../shared/status_badge.dart';
import '../invoice/invoice_create_screen.dart';
import '../invoice/invoice_detail_screen.dart';

class ProviderTripsScreen extends StatefulWidget {
  const ProviderTripsScreen({super.key});

  @override
  State<ProviderTripsScreen> createState() => _ProviderTripsScreenState();
}

class _ProviderTripsScreenState extends State<ProviderTripsScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tab;

  // Active = ASSIGNED + ACCEPTED + IN_PROGRESS ; Completed = DELIVERED + CANCELLED
  final List<String?> _statuses = [null, 'DELIVERED'];
  final List<List<Trip>> _lists = [[], []];
  final List<bool> _loading = [true, true];
  final List<String?> _errors = [null, null];

  @override
  void initState() {
    super.initState();
    _tab = TabController(length: 2, vsync: this);
    _loadAll();
  }

  @override
  void dispose() {
    _tab.dispose();
    super.dispose();
  }

  void _loadAll() {
    _loadTab(0);
    _loadTab(1);
  }

  Future<void> _loadTab(int i) async {
    setState(() {
      _loading[i] = true;
      _errors[i] = null;
    });
    final res = await TripService.listTrips(status: _statuses[i], limit: 50);
    if (!mounted) return;
    if (res['ok'] == true) {
      final trips = TripService.parseList(res);
      // For tab 0 (all) filter out DELIVERED/CANCELLED to show active only
      final filtered = i == 0
          ? trips
              .where((t) => t.status != 'DELIVERED' && t.status != 'CANCELLED')
              .toList()
          : trips;
      setState(() {
        _lists[i] = filtered;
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
            labelColor: const Color(0xFF2563EB),
            unselectedLabelColor: AppTheme.textSecondary,
            indicatorColor: const Color(0xFF2563EB),
            tabs: [
              Tab(text: 'Active (${_lists[0].length})'),
              Tab(text: 'Completed (${_lists[1].length})'),
            ],
          ),
          Expanded(
            child: TabBarView(
              controller: _tab,
              children: [
                _buildList(0, emptyMsg: 'No active trips right now.'),
                _buildList(1, emptyMsg: 'No completed trips yet.'),
              ],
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
          Icon(Icons.drive_eta_outlined, size: 20, color: Color(0xFF2563EB)),
          SizedBox(width: 8),
          Text('Trips',
              style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w600,
                  color: AppTheme.textPrimary)),
        ],
      ),
    );
  }

  Widget _buildList(int i, {required String emptyMsg}) {
    if (_loading[i]) {
      return const Center(
          child: CircularProgressIndicator(color: AppTheme.primary));
    }
    if (_errors[i] != null) {
      return ErrorState(message: _errors[i]!, onRetry: () => _loadTab(i));
    }
    if (_lists[i].isEmpty) {
      return EmptyState(
        icon: Icons.drive_eta_outlined,
        title: 'No trips',
        subtitle: emptyMsg,
      );
    }
    return RefreshIndicator(
      onRefresh: () => _loadTab(i),
      color: AppTheme.primary,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _lists[i].length,
        itemBuilder: (_, j) => _TripCard(
          trip: _lists[i][j],
          isActive: i == 0,
          onAction: () => _loadAll(),
        ),
      ),
    );
  }
}

// ── Trip Card ───────────────────────────────────────────────────────────────────

class _TripCard extends StatefulWidget {
  final Trip trip;
  final bool isActive;
  final VoidCallback onAction;
  const _TripCard(
      {required this.trip, required this.isActive, required this.onAction});

  @override
  State<_TripCard> createState() => _TripCardState();
}

class _TripCardState extends State<_TripCard> {
  bool _loading = false;

  // Valid transitions for provider: ASSIGNED→ACCEPTED→IN_PROGRESS→DELIVERED
  static const _transitions = {
    'ASSIGNED': 'ACCEPTED',
    'ACCEPTED': 'IN_PROGRESS',
    'IN_PROGRESS': 'DELIVERED',
  };

  Future<void> _updateStatus() async {
    final next = _transitions[widget.trip.status];
    if (next == null) return;
    final ok = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        title: Text('Update Trip to $next'),
        content: Text('Mark this trip as $next? This cannot be undone.'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Cancel')),
          ElevatedButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Confirm')),
        ],
      ),
    );
    if (ok != true) return;
    setState(() => _loading = true);
    final res = await TripService.updateTripStatus(widget.trip.id, next);
    if (!mounted) return;
    setState(() => _loading = false);
    if (res['ok'] == true) {
      _snack('Trip updated to $next', AppTheme.primary);
      widget.onAction();
    } else {
      _snack(res['message']?.toString() ?? 'Failed', AppTheme.error);
    }
  }

  void _snack(String msg, Color color) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(msg),
      backgroundColor: color,
      behavior: SnackBarBehavior.floating,
    ));
  }

  Future<void> _openInvoice(BuildContext ctx, Trip t) async {
    // Check if invoice already exists for this trip
    final existing = await InvoiceService.getInvoiceForTrip(t.id);
    if (!ctx.mounted) return;
    if (existing != null) {
      final changed = await Navigator.push<bool>(
          ctx,
          MaterialPageRoute(
            builder: (_) => InvoiceDetailScreen(invoiceId: existing.id),
          ));
      if (changed == true && mounted) {
        widget.onAction();
      }
    } else {
      await Navigator.push(
          ctx,
          MaterialPageRoute(
            builder: (_) => InvoiceCreateScreen(
              tripId: t.id,
              cropName: t.cropName,
              estimatedCost: t.estimatedCost,
            ),
          ));
      if (mounted) {
        widget.onAction();
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = widget.trip;
    final nextStatus = _transitions[t.status];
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
                    color: const Color(0xFFEFF6FF),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: const Icon(Icons.drive_eta_outlined,
                      size: 18, color: Color(0xFF2563EB)),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        t.vehicleType != null
                            ? '${t.vehicleType} — ${t.registrationNumber ?? ''}'
                            : 'Trip #${t.id.substring(0, 8)}',
                        style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: AppTheme.textPrimary),
                      ),
                      Text(
                        _fmtDate(t.createdAt),
                        style: const TextStyle(
                            fontSize: 11, color: AppTheme.textSecondary),
                      ),
                    ],
                  ),
                ),
                StatusBadge(t.status),
              ],
            ),
            if (t.driverLicense != null) ...[
              const SizedBox(height: 8),
              Row(children: [
                const Icon(Icons.badge_outlined,
                    size: 13, color: AppTheme.textSecondary),
                const SizedBox(width: 6),
                Text('Driver: ${t.driverLicense}',
                    style: const TextStyle(
                        fontSize: 12, color: AppTheme.textSecondary)),
              ]),
            ],
            // Timeline
            const SizedBox(height: 8),
            _TimelineRow(t),
            if (_loading) ...[
              const SizedBox(height: 12),
              const LinearProgressIndicator(color: AppTheme.primary),
            ] else if (widget.isActive && nextStatus != null) ...[
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: _updateStatus,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF2563EB),
                    minimumSize: const Size(0, 36),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(8)),
                  ),
                  child: Text('Mark as $nextStatus',
                      style: const TextStyle(fontSize: 13)),
                ),
              ),
            ] else if (t.status == 'DELIVERED') ...[
              const SizedBox(height: 8),
              Row(children: [
                const Icon(Icons.check_circle,
                    size: 14, color: AppTheme.primary),
                const SizedBox(width: 6),
                Text(
                  t.deliveryConfirmation.isConfirmed
                      ? 'Delivery confirmed by farmer'
                      : 'Awaiting farmer confirmation',
                  style: const TextStyle(fontSize: 12, color: AppTheme.primary),
                ),
              ]),
              const SizedBox(height: 10),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  onPressed: () => _openInvoice(context, t),
                  icon: const Icon(Icons.receipt_long_outlined, size: 16),
                  label: const Text('Invoice', style: TextStyle(fontSize: 12)),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: const Color(0xFF7C3AED),
                    side: const BorderSide(color: Color(0xFF7C3AED)),
                    minimumSize: const Size(0, 36),
                    shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(8)),
                  ),
                ),
              ),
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

// ── Trip timeline widget ────────────────────────────────────────────────────────

class _TimelineRow extends StatelessWidget {
  final Trip trip;
  const _TimelineRow(this.trip);

  @override
  Widget build(BuildContext context) {
    final steps = <(String, String, String?)>[
      ('ASSIGNED', 'Assigned', trip.createdAt.toIso8601String()),
      ('ACCEPTED', 'Accepted', trip.acceptedAt),
      ('IN_PROGRESS', 'In Progress', trip.startedAt),
      ('DELIVERED', 'Delivered', trip.deliveredAt),
    ];
    final statusOrder = ['ASSIGNED', 'ACCEPTED', 'IN_PROGRESS', 'DELIVERED'];
    final currentIdx = statusOrder.indexOf(trip.status);

    return Row(
      children: steps.asMap().entries.map((e) {
        final idx = e.key;
        final record = e.value;
        final label = record.$2;
        final ts = record.$3;
        final done = currentIdx >= idx;
        final isLast = idx == steps.length - 1;
        return Expanded(
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    Container(
                      width: 12,
                      height: 12,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: done ? AppTheme.primary : AppTheme.border,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(label,
                        textAlign: TextAlign.center,
                        style: TextStyle(
                            fontSize: 9,
                            color: done
                                ? AppTheme.primary
                                : AppTheme.textSecondary)),
                    if (ts != null && done && idx > 0)
                      Text(
                        _shortDate(ts),
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                            fontSize: 8, color: AppTheme.textHint),
                      ),
                  ],
                ),
              ),
              if (!isLast)
                Expanded(
                  child: Divider(
                    thickness: 1.5,
                    color:
                        currentIdx > idx ? AppTheme.primary : AppTheme.border,
                  ),
                ),
            ],
          ),
        );
      }).toList(),
    );
  }

  String _shortDate(String? iso) {
    if (iso == null) return '';
    try {
      final d = DateTime.parse(iso);
      return '${d.day}/${d.month}';
    } catch (_) {
      return '';
    }
  }
}
