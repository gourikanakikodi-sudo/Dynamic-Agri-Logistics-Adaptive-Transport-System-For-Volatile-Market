import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../models/trip.dart';
import '../../services/trip_service.dart';
import '../../shared/empty_state.dart';
import 'driver_trip_detail_screen.dart';

class DriverTripsScreen extends StatefulWidget {
  const DriverTripsScreen({super.key});

  @override
  State<DriverTripsScreen> createState() => _DriverTripsScreenState();
}

class _DriverTripsScreenState extends State<DriverTripsScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tab;

  static const _tabs = [
    (label: 'Active', status: null, filterActive: true),
    (label: 'Completed', status: 'DELIVERED', filterActive: false),
    (label: 'All', status: null, filterActive: false),
  ];

  final List<List<Trip>> _lists = [[], [], []];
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

  void _loadAll() {
    for (var i = 0; i < 3; i++) {
      _loadTab(i);
    }
  }

  Future<void> _loadTab(int i) async {
    setState(() {
      _loading[i] = true;
      _errors[i] = null;
    });
    final res = await TripService.listTrips(
      status: _tabs[i].status,
      limit: 50,
    );
    if (!mounted) return;
    if (res['ok'] == true) {
      var trips = TripService.parseList(res);
      if (_tabs[i].filterActive) {
        trips = trips.where((t) => t.isActive).toList();
      }
      setState(() {
        _lists[i] = trips;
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
      body: Column(children: [
        _buildHeader(),
        TabBar(
          controller: _tab,
          labelColor: AppTheme.driverColor,
          unselectedLabelColor: AppTheme.textSecondary,
          indicatorColor: AppTheme.driverColor,
          tabs: List.generate(
              3, (i) => Tab(text: '${_tabs[i].label} (${_lists[i].length})')),
        ),
        Expanded(
          child: TabBarView(
            controller: _tab,
            children: List.generate(3, _buildList),
          ),
        ),
      ]),
    );
  }

  Widget _buildHeader() {
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
      color: AppTheme.surface,
      child: const Row(children: [
        Icon(Icons.route_outlined, size: 20, color: AppTheme.driverColor),
        SizedBox(width: 8),
        Text('My Trips',
            style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w600,
                color: AppTheme.textPrimary)),
      ]),
    );
  }

  Widget _buildList(int i) {
    if (_loading[i]) {
      return const Center(
          child: CircularProgressIndicator(color: AppTheme.driverColor));
    }
    if (_errors[i] != null) {
      return ErrorState(message: _errors[i]!, onRetry: () => _loadTab(i));
    }
    if (_lists[i].isEmpty) {
      return EmptyState(
        icon: Icons.route_outlined,
        title: 'No trips',
        subtitle: i == 0
            ? 'No active assignments right now.'
            : i == 1
                ? 'No completed trips yet.'
                : 'No trips in your history.',
      );
    }
    return RefreshIndicator(
      onRefresh: () => _loadTab(i),
      color: AppTheme.driverColor,
      child: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: _lists[i].length,
        itemBuilder: (_, j) => Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: _TripCard(
            trip: _lists[i][j],
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(
                  builder: (_) =>
                      DriverTripDetailScreen(tripId: _lists[i][j].id)),
            ).then((_) => _loadTab(i)),
          ),
        ),
      ),
    );
  }
}

// ── Trip card ──────────────────────────────────────────────────────────────────

class _TripCard extends StatelessWidget {
  final Trip trip;
  final VoidCallback onTap;
  const _TripCard({required this.trip, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Card(
      elevation: 0,
      shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: const BorderSide(color: AppTheme.border)),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: const Color(0xFFFFFBEB),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Icon(Icons.local_shipping_outlined,
                    size: 20, color: AppTheme.driverColor),
              ),
              const SizedBox(width: 12),
              Expanded(
                  child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    trip.cropName != null
                        ? '${trip.cropName} — ${trip.quantityTonnes?.toStringAsFixed(1) ?? '?'} T'
                        : trip.vehicleType?.replaceAll('_', ' ') ??
                            'Trip Assignment',
                    style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w600,
                        color: AppTheme.textPrimary),
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: 2),
                  Text(
                    trip.registrationNumber ?? 'No vehicle assigned',
                    style: const TextStyle(
                        fontSize: 12, color: AppTheme.textSecondary),
                  ),
                ],
              )),
              _StatusBadge(trip.status),
            ]),
            const SizedBox(height: 10),
            Row(children: [
              _InfoChip(Icons.calendar_today_outlined, _fmt(trip.createdAt)),
              if (trip.estimatedCost != null) ...[
                const SizedBox(width: 12),
                _InfoChip(Icons.currency_rupee,
                    '₹${trip.estimatedCost!.toStringAsFixed(0)}'),
              ],
            ]),
          ]),
        ),
      ),
    );
  }

  String _fmt(DateTime dt) => '${dt.day.toString().padLeft(2, '0')}/'
      '${dt.month.toString().padLeft(2, '0')}/'
      '${dt.year}';
}

// ── Small helpers ──────────────────────────────────────────────────────────────

class _StatusBadge extends StatelessWidget {
  final String status;
  const _StatusBadge(this.status);

  @override
  Widget build(BuildContext context) {
    final (Color fg, Color bg) = switch (status.toUpperCase()) {
      'ASSIGNED' => (const Color(0xFFF59E0B), const Color(0xFFFFFBEB)),
      'ACCEPTED' => (const Color(0xFF16A34A), AppTheme.primaryLight),
      'IN_PROGRESS' => (const Color(0xFF2563EB), const Color(0xFFEFF6FF)),
      'DELIVERED' => (const Color(0xFF16A34A), AppTheme.primaryLight),
      'CANCELLED' => (AppTheme.error, const Color(0xFFFEF2F2)),
      _ => (AppTheme.textSecondary, AppTheme.background),
    };
    final label = status
        .replaceAll('_', ' ')
        .split(' ')
        .map((w) => w.isEmpty ? '' : '${w[0]}${w.substring(1).toLowerCase()}')
        .join(' ');
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration:
          BoxDecoration(color: bg, borderRadius: BorderRadius.circular(20)),
      child: Text(label,
          style:
              TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: fg)),
    );
  }
}

class _InfoChip extends StatelessWidget {
  final IconData icon;
  final String label;
  const _InfoChip(this.icon, this.label);

  @override
  Widget build(BuildContext context) {
    return Row(mainAxisSize: MainAxisSize.min, children: [
      Icon(icon, size: 12, color: AppTheme.textSecondary),
      const SizedBox(width: 4),
      Text(label,
          style: const TextStyle(fontSize: 12, color: AppTheme.textSecondary)),
    ]);
  }
}
