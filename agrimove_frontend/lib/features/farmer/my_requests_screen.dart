import 'package:flutter/material.dart';
import '../../core/theme.dart';
import '../../models/transport_request.dart';
import '../../services/transport_request_service.dart';
import '../../shared/empty_state.dart';
import '../../shared/status_badge.dart';
import 'request_details_screen.dart';

class MyRequestsScreen extends StatefulWidget {
  const MyRequestsScreen({super.key});
  @override
  State<MyRequestsScreen> createState() => _State();
}

class _State extends State<MyRequestsScreen> {
  List<TransportRequest> _requests = [];
  bool _loading = true;
  String? _error;
  String? _filterStatus;

  static const _statuses = [
    'All',
    'DRAFT',
    'OPEN',
    'MATCHED',
    'BOOKED',
    'IN_TRANSIT',
    'DELIVERED',
    'CANCELLED'
  ];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final res = await TransportRequestService.getMyRequests(
      status: _filterStatus == 'All' ? null : _filterStatus,
    );
    if (!mounted) return;
    if (res['ok'] == true) {
      final data =
          (res['data'] as Map<String, dynamic>?)?['data'] as List<dynamic>? ??
              [];
      setState(() {
        _requests = data
            .map((e) => TransportRequest.fromJson(e as Map<String, dynamic>))
            .toList();
        _loading = false;
      });
    } else {
      setState(() {
        _error = res['message']?.toString();
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.background,
      appBar: AppBar(
          title: const Text('My Requests'), backgroundColor: AppTheme.surface),
      body: Column(children: [
        // Filter chips
        SizedBox(
          height: 48,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            itemCount: _statuses.length,
            separatorBuilder: (_, __) => const SizedBox(width: 8),
            itemBuilder: (_, i) {
              final s = _statuses[i];
              final selected = (_filterStatus ?? 'All') == s;
              return FilterChip(
                label: Text(s,
                    style: TextStyle(
                        fontSize: 12,
                        color: selected ? Colors.white : AppTheme.textPrimary)),
                selected: selected,
                onSelected: (_) {
                  setState(() => _filterStatus = s == 'All' ? null : s);
                  _load();
                },
                selectedColor: AppTheme.primary,
                checkmarkColor: Colors.white,
                backgroundColor: AppTheme.surface,
              );
            },
          ),
        ),
        Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? ErrorState(message: _error!, onRetry: _load)
                    : _requests.isEmpty
                        ? const EmptyState(
                            icon: Icons.list_alt_outlined,
                            title: 'No requests found',
                            subtitle:
                                'Create a transport request to get started.',
                          )
                        : RefreshIndicator(
                            onRefresh: _load,
                            child: ListView.separated(
                              padding: const EdgeInsets.all(16),
                              itemCount: _requests.length,
                              separatorBuilder: (_, __) =>
                                  const SizedBox(height: 10),
                              itemBuilder: (_, i) => _RequestCard(
                                request: _requests[i],
                                onTap: () async {
                                  final changed = await Navigator.push<bool>(
                                      context,
                                      MaterialPageRoute(
                                          builder: (_) => RequestDetailsScreen(
                                              requestId: _requests[i].id)));
                                  if (changed == true && mounted) _load();
                                },
                              ),
                            ),
                          )),
      ]),
    );
  }
}

class _RequestCard extends StatelessWidget {
  final TransportRequest request;
  final VoidCallback onTap;
  const _RequestCard({required this.request, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: AppTheme.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppTheme.border),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
            Expanded(
                child: Text(
              request.cropName ?? 'Unknown Crop',
              style: const TextStyle(
                  fontWeight: FontWeight.w600,
                  fontSize: 15,
                  color: AppTheme.textPrimary),
              overflow: TextOverflow.ellipsis,
            )),
            StatusBadge(request.status),
          ]),
          const SizedBox(height: 8),
          _row(Icons.scale_outlined,
              '${request.quantityTonnes} ${request.unit}'),
          const SizedBox(height: 4),
          _row(Icons.location_on_outlined, request.pickupLocation.display),
          const SizedBox(height: 4),
          _row(Icons.flag_outlined, request.destination.display),
          const SizedBox(height: 4),
          _row(
              Icons.calendar_today_outlined, _fmt(request.requestedPickupTime)),
        ]),
      ),
    );
  }

  Widget _row(IconData icon, String text) => Row(children: [
        Icon(icon, size: 14, color: AppTheme.textSecondary),
        const SizedBox(width: 6),
        Expanded(
            child: Text(text,
                style: const TextStyle(
                    fontSize: 12, color: AppTheme.textSecondary),
                overflow: TextOverflow.ellipsis)),
      ]);

  String _fmt(DateTime dt) => '${dt.day}/${dt.month}/${dt.year}';
}
